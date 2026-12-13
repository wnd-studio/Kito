// Cópia dos dados do celular na conta (tabela kito_backups, kind 'mobile').
// Mesma regra do PC: a revisão impede sobrescrever em silêncio o que outro aparelho salvou.
import { CLOUD_KEY, CLOUD_URL } from './cloud.js';
import { checkPassphrase, deriveKey, isSealed, open, seal, WRONG_PASSPHRASE } from '../../public/vault.js';

import { fromComputer } from './from-computer.js';

const STATE = 'kito.mobile.backup.v1';
const VAULT = 'kito.mobile.vault.v1';
const BEFORE = 'kito.mobile.before-restore';
const LISTS = ['tasks', 'routines', 'transactions', 'bills', 'jobs', 'spaces', 'shortcuts'];
export const hasData = data => LISTS.some(key => data?.[key]?.length);

export function createCloudBackup({ auth, storage, getData, applyData, fetchImpl = (...args) => fetch(...args), device = 'Celular', iterations }) {
  let running = null;
  let state = {};
  let vault = null;

  const load = async () => {
    try { state = JSON.parse((await storage.get(STATE)) || '{}'); } catch { state = {}; }
    try { vault = JSON.parse((await storage.get(VAULT)) || 'null'); } catch { vault = null; }
  };
  const keep = async next => { state = next; await storage.set(STATE, JSON.stringify(next)); };
  const keepVault = async next => { vault = next; await storage.set(VAULT, JSON.stringify(next)); };
  const keyFor = userId => vault?.userId === userId && vault.key ? vault : null;
  // Sem a chave certa: 'create' (criar a senha) ou 'unlock' (digitar a que já protege a cópia).
  async function lock(userId, mode) {
    await keepVault(null);
    await keep({ ...state, error: '', lock: { userId, mode } });
  }

  async function rest(query, { method = 'GET', body } = {}) {
    const token = await auth.accessToken();
    const response = await fetchImpl(`${CLOUD_URL}/rest/v1/kito_backups${query}`, {
      method,
      headers: {
        apikey: CLOUD_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
        ...(method === 'GET' ? {} : { Prefer: 'return=representation' })
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => null);
    if (response.ok && Array.isArray(data)) return data;
    if (response.status === 409) return [];
    if (data?.code === 'PGRST205' || data?.code === '42P01') throw Error('A conta ainda não está preparada para guardar dados.');
    throw Error(data?.message || `O servidor da conta respondeu ${response.status}.`);
  }
  const mine = userId => `user_id=eq.${encodeURIComponent(userId)}&kind=eq.mobile`;
  const head = async userId => (await rest(`?${mine(userId)}&select=rev,device,updated_at,format:data->>format,salt:data->>salt`))[0] || null;
  const otherKey = (remote, held) => remote?.format === 'kito-enc' && remote.salt !== held.salt;
  const saved = (userId, rev, json) => keep({ userId, rev, json, at: new Date().toISOString() });
  const conflicted = (userId, remote) => keep({ ...state, error: '', conflict: { userId, device: remote?.device || '', at: remote?.updated_at || '' } });

  async function upload(userId, expected) {
    const data = getData();
    const json = JSON.stringify(data);
    const row = { rev: (expected || 0) + 1, device, data: await seal(data, keyFor(userId)), updated_at: new Date().toISOString() };
    const rows = expected
      ? await rest(`?${mine(userId)}&rev=eq.${expected}&select=rev`, { method: 'PATCH', body: row })
      : await rest('?select=rev', { method: 'POST', body: { ...row, user_id: userId, kind: 'mobile' } });
    if (!rows.length) return false;
    await saved(userId, row.rev, json);
    return true;
  }

  async function download(userId) {
    const row = (await rest(`?${mine(userId)}&select=rev,data`))[0];
    if (!row) throw Error('Não há cópia salva nesta conta.');
    const content = isSealed(row.data) ? await open(row.data, keyFor(userId)) : row.data;
    await storage.set(BEFORE, JSON.stringify(getData()));
    await applyData(content);
    await saved(userId, row.rev, JSON.stringify(getData()));
    // Cópia antiga, sem cifra: regrava protegida.
    if (!isSealed(row.data)) await upload(userId, row.rev);
  }

  async function run(choice) {
    await load();
    const user = auth.user();
    if (!user) return;
    try {
      const held = keyFor(user.id);
      if (!held) return await lock(user.id, (await head(user.id))?.format === 'kito-enc' ? 'unlock' : 'create');
      if (choice === 'cloud') await download(user.id);
      else if (choice === 'local') {
        const remote = await head(user.id);
        if (otherKey(remote, held)) await lock(user.id, 'unlock');
        else if (!await upload(user.id, remote?.rev)) await conflicted(user.id, await head(user.id));
      } else if (state.conflict?.userId === user.id) {
        // Espera a escolha.
      } else if (state.userId === user.id && state.rev) {
        if (state.json === JSON.stringify(getData())) { if (state.error) await keep({ ...state, error: '' }); }
        else if (!await upload(user.id, state.rev)) await conflicted(user.id, await head(user.id));
      } else {
        const remote = await head(user.id);
        if (otherKey(remote, held)) await lock(user.id, 'unlock');
        else if (remote && !hasData(getData())) await download(user.id);
        else if (remote || (state.userId && state.userId !== user.id)) await conflicted(user.id, remote);
        else if (hasData(getData()) && !await upload(user.id, 0)) await conflicted(user.id, await head(user.id));
      }
    } catch (error) {
      if (error.message === WRONG_PASSPHRASE) await lock(user.id, 'unlock');
      else await keep({ ...state, error: error.message });
    }
  }

  async function sync(choice) {
    while (running) { await running.catch(() => {}); if (!choice) return status(); }
    running = run(choice).finally(() => { running = null; });
    await running;
    return status();
  }

  function status() {
    const user = auth.user();
    const own = user && state.userId === user.id;
    return {
      at: own ? state.at || '' : '',
      error: state.error || '',
      locked: user && !keyFor(user.id) && state.lock?.userId === user.id ? state.lock.mode : '',
      conflict: user && state.conflict?.userId === user.id ? state.conflict : null
    };
  }

  async function setPassphrase(passphrase) {
    const user = auth.user();
    if (!user) throw Error('Entre na conta primeiro.');
    checkPassphrase(passphrase);
    return exclusive(async () => {
    await load();
    const row = (await rest(`?${mine(user.id)}&select=data`))[0];
    const held = isSealed(row?.data)
      ? await deriveKey(passphrase, row.data.salt, row.data.iter)
      : await deriveKey(passphrase, undefined, iterations);
    if (isSealed(row?.data)) await open(row.data, held);
    await keepVault({ userId: user.id, ...held });
    await keep({ ...state, json: '', error: '', lock: null });
    return run();
    });
  }

  async function exclusive(task) {
    while (running) await running.catch(() => {});
    running = task().finally(() => { running = null; });
    return running;
  }

  async function reset() {
    const user = auth.user();
    if (!user) throw Error('Entre na conta primeiro.');
    return exclusive(async () => {
      await rest(`?${mine(user.id)}`, { method: 'DELETE' });
      if (await head(user.id)) throw Error('A conta não deixou apagar a cópia. Tente de novo.');
      await keep({});
      await lock(user.id, 'create');
      return status();
    });
  }

  // Só lê a cópia do PC (senha da cópia DO COMPUTADOR); nada é gravado na linha dele.
  async function pullComputer(passphrase) {
    const user = auth.user();
    if (!user) throw Error('Entre na conta primeiro.');
    return exclusive(async () => {
      const row = (await rest(`?user_id=eq.${encodeURIComponent(user.id)}&kind=eq.desktop&select=data`))[0];
      if (!row) throw Error('O computador ainda não salvou uma cópia nesta conta.');
      const content = isSealed(row.data)
        ? await open(row.data, await deriveKey(passphrase, row.data.salt, row.data.iter))
        : row.data;
      const received = fromComputer(content);
      await storage.set(BEFORE, JSON.stringify(getData()));
      await applyData(received);
    });
  }

  return { load, sync, status, setPassphrase, reset, pullComputer, forget: () => keepVault(null) };
}
