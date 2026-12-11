// Conta do Kito: o celular entra com e-mail e senha criados no Kito para Windows
// e troca os dados com o computador pela rede Wi-Fi.
import { Preferences } from '@capacitor/preferences';

const KEY = 'kito.mobile.sync.v1';
export const DEFAULT_PORT = 4518;
const empty = () => ({server: '', email: '', token: '', base: null, dirty: false, last: '', error: ''});
let state = empty();

export const syncState = () => state;
export const isLoggedIn = () => Boolean(state.token);

export async function loadSync(native) {
  try {
    const raw = native ? (await Preferences.get({key: KEY})).value : localStorage.getItem(KEY);
    if (raw) state = {...empty(), ...JSON.parse(raw)};
  } catch { state = empty(); }
  return state;
}
export async function saveSync(native) {
  const raw = JSON.stringify(state);
  if (native) await Preferences.set({key: KEY, value: raw});
  else localStorage.setItem(KEY, raw);
}
export function patchSync(patch) { state = {...state, ...patch}; return state; }

// Aceita "192.168.0.5", "192.168.0.5:4518" ou "http://192.168.0.5:4518".
export function normalizeServer(input) {
  let text = String(input || '').trim().replace(/\/+$/, '');
  if (!text) throw Error('Informe o endereço mostrado no Kito do computador.');
  if (!/^https?:\/\//i.test(text)) text = `http://${text}`;
  let url;
  try { url = new URL(text); } catch { throw Error('Endereço inválido. Exemplo: 192.168.0.10:4518'); }
  if (!url.port && url.protocol === 'http:') url.port = String(DEFAULT_PORT);
  return `${url.protocol}//${url.host}`;
}

async function call(path, body, token, timeout = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${state.server}${path}`, {
      method: body === undefined ? 'GET' : 'POST', signal: controller.signal,
      headers: {'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {})},
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let result = {};
    try { result = await response.json(); } catch { /* resposta sem corpo */ }
    if (!response.ok) {
      const error = Error(result.error || `Falha ${response.status}.`);
      error.status = response.status;
      throw error;
    }
    return result;
  } catch (error) {
    if (error.status) throw error;
    const failure = Error('Não encontrei o Kito no computador. Confira se ele está aberto, no mesmo Wi-Fi, e se o endereço está certo.');
    failure.offline = true;
    throw failure;
  } finally { clearTimeout(timer); }
}

export async function login({server, email, password, device}) {
  state = {...empty(), server: normalizeServer(server), email: String(email || '').trim()};
  const result = await call('/login', {email, password, device});
  state = {...state, email: result.email, token: result.token};
  return state;
}
export async function logout() {
  try { if (state.token) await call('/logout', {}, state.token, 5000); } catch { /* sair funciona mesmo sem o PC */ }
  state = empty();
}
export const exchange = payload => call('/sync', payload, state.token);
