// Cópia dos dados do PC na conta (Supabase, tabela kito_backups; ver supabase/schema.sql).
// Uma cópia inteira por conta, com número de revisão: nunca sobrescreve em silêncio o que
// outro computador salvou. Vai tudo, para quem entra não ter que configurar de novo: dados,
// currículos (data.files), chaves do Pluggy, do Groq e do Gmail e ajustes (data.secrets).
// Tudo sobe cifrado com a senha da cópia (public/vault.js): sem a senha nada é enviado, e
// quem administra o servidor não consegue ler. Cópias antigas, sem cifra, ainda são lidas
// e regravadas cifradas.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { CLOUD_KEY, CLOUD_URL } from './cloud.mjs';
import { dbPath, resumeFolder } from './core.mjs';
import './hub.mjs'; // garante o esquema antes de ler
import { checkPassphrase, deriveKey, isSealed, open, seal, WRONG_PASSPHRASE } from './public/vault.js';
import { syncAccount } from './sync.mjs';

syncAccount(); // as tabelas da conta na rede local só nascem no primeiro uso

// Ordem de gravação (pais antes dos filhos).
const TABLES = [
  'opportunities', 'events', 'runs', 'mail_links', 'job_alerts', 'dismissed_opportunities',
  'hub_events', 'hub_tasks', 'hub_routines', 'hub_routine_days', 'hub_transactions', 'finance_bills',
  'finance_bill_payments', 'finance_budgets', 'hub_spaces', 'hub_space_items', 'hub_shortcuts',
  'hub_health_meals', 'hub_health_sleep', 'hub_health_weights', 'hub_preferences',
  'bank_items', 'bank_accounts', 'bank_transactions', 'bank_category_overrides', 'sync_account', 'sync_tokens'
];
const RESUME_TYPES = new Set(['.pdf', '.doc', '.docx']);
const FILE_LIMIT = 5 * 1024 * 1024, FILES_LIMIT = 15 * 1024 * 1024;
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
    // O caminho do currículo muda de um computador para outro: vai só o nome do arquivo.
    if (name === 'opportunities') rows = rows.map(row => ({ ...row, resume_path: inResumeFolder(row.resume_path) }));
    tables[name] = rows;
  }
  return { format: 'kito-desktop', version: 1, tables };
}

const inResumeFolder = path => path && resolve(dirname(resolve(resumeFolder(), path))) === resumeFolder() ? basename(path) : '';
const validName = name => typeof name === 'string' && name === basename(name) && !/[\\/:]/.test(name) && RESUME_TYPES.has(extname(name).toLowerCase());

function readResumes() {
  const folder = resumeFolder(), files = [];
  let total = 0, skipped = 0;
  for (const name of readdirSync(folder).filter(validName).sort()) {
    try {
      const info = statSync(join(folder, name));
      if (!info.isFile()) continue;
      if (info.size > FILE_LIMIT || total + info.size > FILES_LIMIT) { skipped++; continue; }
      total += info.size;
      files.push({ name, data: readFileSync(join(folder, name)).toString('base64') });
    } catch { skipped++; }
  }
  return { files, skipped };
}

// Só grava dentro da pasta de currículos e nunca por cima de um arquivo que já existe.
function writeResumes(files) {
  const folder = resumeFolder();
  for (const file of Array.isArray(files) ? files : []) {
    if (!validName(file?.name) || typeof file.data !== 'string' || file.data.length > FILE_LIMIT * 2) continue;
    const target = join(folder, file.name);
    if (!existsSync(target)) writeFileSync(target, Buffer.from(file.data, 'base64'));
  }
}

export const isEmpty = () => USER_TABLES.every(name => !exists(name) || !D().prepare(`SELECT 1 FROM ${name} LIMIT 1`).get()) &&
  !/"onboarded":true/.test(D().prepare("SELECT value FROM hub_preferences WHERE key='profile'").get()?.value || '');

// Um registro restaurado nunca pode provocar envio neste computador.
function safeRow(table, row, now) {
  if (table !== 'opportunities') return row;
  const resume = validName(row.resume_path) && existsSync(join(resumeFolder(), row.resume_path)) ? join(resumeFolder(), row.resume_path) : '';
  const safe = { ...row, resume_path: resume, notified_at: row.notified_at || now, desktop_notified_at: row.desktop_notified_at || now };
  if (safe.status === 'approved') Object.assign(safe, { status: 'pending_review', decided_at: null });
  return safe;
}

export function importData(data) {
  if (data?.format !== 'kito-desktop' || data.version !== 1 || !data.tables) throw Error('A cópia da conta está em um formato que esta versão não conhece.');
  const db = D(), now = new Date().toISOString();
  writeResumes(data.files);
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
  resumes: data.files?.length || 0,
  tasks: data.tables.hub_tasks?.length || 0
});
const hashOf = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

const text = (value, limit = 500) => typeof value === 'string' && value.length > 0 && value.length <= limit;
const plain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
// Formato aceito para cada chave ou ajuste, na ida e na volta.
const VALID = {
  pluggy: value => text(value?.clientId) && text(value?.clientSecret),
  groq: value => text(value),
  gmail: value => plain(value) && text(value.clientId, 1000) && JSON.stringify(value).length <= 20000,
  prefs: value => plain(value) && Object.entries(value).every(([key, item]) => /^kito\.\w{1,40}$/.test(key) && typeof item === 'string') && JSON.stringify(value).length <= 200000,
  startup: value => value === true
};

const memoryVault = () => { let value = null; return { read: () => value, write: next => { value = next; } }; };

// vault: guarda neste aparelho a chave derivada da senha da cópia ({ userId, key, salt, iter }).
export function createCloudBackup({ auth, fetchImpl = fetch, device = hostname(), onRestore = () => {}, secrets = {}, vault = memoryVault(), iterations }) {
  let running = null;

  const keyFor = userId => { const held = vault.read(); return held?.userId === userId && held.key ? held : null; };
  // Sem a chave certa: 'create' (criar a senha) ou 'unlock' (digitar a que já protege a cópia).
  function lock(userId, mode) {
    vault.write(null);
    writeState({ ...readState(), error: '', lock: { userId, mode } });
  }

  // secrets: { nome: { read, write } }. O que não estiver configurado aqui não sobe.
  const current = name => {
    try { const value = secrets[name]?.read(); return value && VALID[name](value) ? value : null; } catch { return null; }
  };
  const snapshot = () => {
    const data = exportData();
    const { files, skipped } = readResumes();
    if (files.length) data.files = files;
    if (skipped) data.skippedFiles = skipped;
    for (const name of Object.keys(VALID)) {
      const value = current(name);
      if (value) (data.secrets ||= {})[name] = value;
    }
    return data;
  };
  function restoreSecrets(saved, replace) {
    for (const name of Object.keys(VALID)) {
      const value = saved?.[name];
      if (!secrets[name] || !value || !VALID[name](value)) continue;
      // Sozinho, só preenche o que falta; o que já existe neste PC só é trocado a pedido.
      // Os ajustes de aparência voltam sempre, por cima dos de uma instalação nova.
      if (name === 'prefs') secrets.prefs.write({ ...current('prefs'), ...value });
      else if (replace || !current(name)) secrets[name].write(value);
    }
  }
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
  const remoteHead = async userId => (await rest(`?${mine(userId)}&select=rev,device,updated_at,format:data->>format,salt:data->>salt`))[0] || null;
  // A cópia passou a ser protegida por outra senha (criada ou trocada em outro computador).
  const otherKey = (remote, held) => remote?.format === 'kito-enc' && remote.salt !== held.salt;

  function saved(userId, rev, data, extra = {}) {
    const state = { userId, rev, hash: hashOf(data), at: new Date().toISOString(), counts: counts(data), skippedFiles: data.skippedFiles || 0, ...extra };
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
    const row = { rev: (expected || 0) + 1, device, data: await seal(data, keyFor(userId)), updated_at: new Date().toISOString() };
    const rows = expected
      ? await rest(`?${mine(userId)}&rev=eq.${expected}&select=rev`, { method: 'PATCH', body: row })
      : await rest('?select=rev', { method: 'POST', body: { ...row, user_id: userId, kind: 'desktop' } });
    if (!rows.length) return false;
    saved(userId, row.rev, data);
    return true;
  }

  async function download(userId, replace) {
    const row = (await rest(`?${mine(userId)}&select=rev,data`))[0];
    if (!row) throw Error('Não há cópia salva nesta conta.');
    const content = isSealed(row.data) ? await open(row.data, keyFor(userId)) : row.data;
    localCopy();
    importData(content);
    restoreSecrets(content.secrets, replace);
    saved(userId, row.rev, snapshot(), { restoredAt: new Date().toISOString() });
    onRestore();
    // Cópia antiga, sem cifra: regrava protegida.
    if (!isSealed(row.data)) await upload(userId, row.rev, snapshot());
  }

  async function run(choice) {
    const user = auth.status().user;
    if (!user) return { signedIn: false };
    try {
      const held = keyFor(user.id);
      if (!held) {
        lock(user.id, (await remoteHead(user.id))?.format === 'kito-enc' ? 'unlock' : 'create');
        return status();
      }
      const state = readState();
      const data = snapshot();
      if (choice === 'cloud') await download(user.id, true);
      else if (choice === 'local') {
        const remote = await remoteHead(user.id);
        if (otherKey(remote, held)) lock(user.id, 'unlock');
        else if (!await upload(user.id, remote?.rev, data)) conflicted(user.id, await remoteHead(user.id));
      } else if (state.conflict?.userId === user.id) {
        // Espera a escolha do usuário.
      } else if (state.userId === user.id && state.rev) {
        if (state.hash === hashOf(data)) { if (state.error) writeState({ ...state, error: '' }); }
        else if (!await upload(user.id, state.rev, data)) conflicted(user.id, await remoteHead(user.id));
      } else {
        const remote = await remoteHead(user.id);
        if (otherKey(remote, held)) lock(user.id, 'unlock');
        else if (remote && isEmpty()) { await download(user.id); return { ...status(), restored: true }; }
        // Cópia já existente, ou dados deste PC vindos de outra conta: o usuário decide.
        if (remote || (state.userId && state.userId !== user.id)) conflicted(user.id, remote);
        else if (!isEmpty() && !await upload(user.id, 0, data)) conflicted(user.id, await remoteHead(user.id));
      }
    } catch (error) {
      if (error.message === WRONG_PASSPHRASE) lock(user.id, 'unlock');
      else writeState({ ...readState(), error: error.message });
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
      skippedFiles: own ? state.skippedFiles || 0 : 0,
      error: state.error || '',
      locked: !keyFor(user.id) && state.lock?.userId === user.id ? state.lock.mode : '',
      conflict: state.conflict?.userId === user.id ? { device: state.conflict.device, at: state.conflict.at } : null
    };
  }

  // Uma cópia por vez; um pedido com escolha espera a que está em andamento.
  async function sync(choice) {
    while (running) { const current = running; await current.catch(() => {}); if (!choice) return status(); }
    running = run(choice).finally(() => { running = null; });
    return running;
  }

  // Cria a senha da cópia, ou confere a que já protege a cópia da conta.
  async function setPassphrase(passphrase) {
    const user = auth.status().user;
    if (!user) throw Error('Entre na conta primeiro.');
    checkPassphrase(passphrase);
    return exclusive(async () => {
    const row = (await rest(`?${mine(user.id)}&select=data`))[0];
    const held = isSealed(row?.data)
      ? await deriveKey(passphrase, row.data.salt, row.data.iter)
      : await deriveKey(passphrase, undefined, iterations);
    if (isSealed(row?.data)) await open(row.data, held); // senha errada para aqui
    vault.write({ userId: user.id, ...held });
    // Sem hash, a próxima gravação regrava a cópia mesmo sem mudança nos dados.
    writeState({ ...readState(), hash: '', error: '', lock: null });
    return run();
    });
  }

  async function exclusive(task) {
    while (running) await running.catch(() => {});
    running = task().finally(() => { running = null; });
    return running;
  }

  // Esqueceu a senha: apaga a cópia da conta. Os dados deste computador ficam.
  async function reset() {
    const user = auth.status().user;
    if (!user) throw Error('Entre na conta primeiro.');
    return exclusive(async () => {
      await rest(`?${mine(user.id)}`, { method: 'DELETE' });
      if (await remoteHead(user.id)) throw Error('A conta não deixou apagar a cópia. Tente de novo.');
      writeState({});
      lock(user.id, 'create');
      return status();
    });
  }

  return { sync, status, setPassphrase, reset, forget: () => vault.write(null) };
}
