// Cópia dos dados do celular na conta (tabela kito_backups, kind 'mobile').
// Mesma regra do PC: a revisão impede sobrescrever em silêncio o que outro aparelho salvou.
import { CLOUD_KEY, CLOUD_URL } from './cloud.js';

const STATE = 'kito.mobile.backup.v1';
const BEFORE = 'kito.mobile.before-restore';
const LISTS = ['tasks', 'routines', 'transactions', 'bills', 'jobs', 'spaces', 'shortcuts'];
export const hasData = data => LISTS.some(key => data?.[key]?.length);

export function createCloudBackup({ auth, storage, getData, applyData, fetchImpl = (...args) => fetch(...args), device = 'Celular' }) {
  let running = null;
  let state = {};

  const load = async () => { try { state = JSON.parse((await storage.get(STATE)) || '{}'); } catch { state = {}; } };
  const keep = async next => { state = next; await storage.set(STATE, JSON.stringify(next)); };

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
  const head = async userId => (await rest(`?${mine(userId)}&select=rev,device,updated_at`))[0] || null;
  const saved = (userId, rev, json) => keep({ userId, rev, json, at: new Date().toISOString() });
  const conflicted = (userId, remote) => keep({ ...state, error: '', conflict: { userId, device: remote?.device || '', at: remote?.updated_at || '' } });

  async function upload(userId, expected) {
    const data = getData();
    const json = JSON.stringify(data);
    const row = { rev: (expected || 0) + 1, device, data, updated_at: new Date().toISOString() };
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
    await storage.set(BEFORE, JSON.stringify(getData()));
    await applyData(row.data);
    await saved(userId, row.rev, JSON.stringify(getData()));
  }

  async function run(choice) {
    await load();
    const user = auth.user();
    if (!user) return;
    try {
      if (choice === 'cloud') await download(user.id);
      else if (choice === 'local') {
        if (!await upload(user.id, (await head(user.id))?.rev)) await conflicted(user.id, await head(user.id));
      } else if (state.conflict?.userId === user.id) {
        // Espera a escolha.
      } else if (state.userId === user.id && state.rev) {
        if (state.json === JSON.stringify(getData())) { if (state.error) await keep({ ...state, error: '' }); }
        else if (!await upload(user.id, state.rev)) await conflicted(user.id, await head(user.id));
      } else {
        const remote = await head(user.id);
        if (remote && !hasData(getData())) await download(user.id);
        else if (remote || (state.userId && state.userId !== user.id)) await conflicted(user.id, remote);
        else if (hasData(getData()) && !await upload(user.id, 0)) await conflicted(user.id, await head(user.id));
      }
    } catch (error) {
      await keep({ ...state, error: error.message });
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
      conflict: user && state.conflict?.userId === user.id ? state.conflict : null
    };
  }

  return { load, sync, status };
}
