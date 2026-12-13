// Login com Google ou GitHub pelo Supabase (PKCE). O navegador do sistema volta para o app
// pelo endereço br.net.wnd.kito://auth/callback.
export const CLOUD_URL = 'https://qbjxkwpjvltueurwsbsp.supabase.co';
export const CLOUD_KEY = 'sb_publishable_rYO7Tgh9rtC5pY7HiyaazQ_aD9MFCAq';
export const REDIRECT = 'br.net.wnd.kito://auth/callback';
const SESSION = 'kito.mobile.cloud.v1';
const PENDING = 'kito.mobile.cloud.pending';

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function createCloudAuth({ storage, openUrl, fetchImpl = (...args) => fetch(...args) }) {
  let user = null;
  let refreshing = null;

  async function request(path, body, accessToken) {
    const response = await fetchImpl(`${CLOUD_URL}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: CLOUD_KEY, 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(body || {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error_description || data.msg || data.message || `O servidor de login respondeu ${response.status}.`);
    return data;
  }

  const read = async key => {
    try { return JSON.parse((await storage.get(key)) || 'null'); } catch { return null; }
  };

  async function load() {
    user = (await read(SESSION))?.user || null;
    return user;
  }

  async function signIn(provider) {
    if (provider !== 'google' && provider !== 'github') throw Error('Provedor de login inválido.');
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    await storage.set(PENDING, JSON.stringify({ verifier }));
    await openUrl(`${CLOUD_URL}/auth/v1/authorize?${new URLSearchParams({ provider, redirect_to: REDIRECT, code_challenge: challenge, code_challenge_method: 's256' })}`);
  }

  // Devolve null quando o endereço não é o retorno de um login iniciado aqui.
  async function handleUrl(url) {
    if (!String(url || '').startsWith(REDIRECT)) return null;
    const pending = await read(PENDING);
    if (!pending?.verifier) return null;
    const query = new URLSearchParams(String(url).slice(REDIRECT.length).replace(/^[?#]/, '').split('#')[0]);
    const code = query.get('code');
    await storage.set(PENDING, '');
    if (!code) throw Error('O login não foi autorizado.');
    const data = await request('token?grant_type=pkce', { auth_code: code, code_verifier: pending.verifier });
    if (!data.access_token || !data.refresh_token || !data.user) throw Error('Resposta de login incompleta.');
    const meta = data.user.user_metadata || {};
    user = { id: String(data.user.id || ''), email: String(data.user.email || ''), name: String(meta.full_name || meta.name || meta.user_name || ''), provider: String(data.user.app_metadata?.provider || '') };
    await storage.set(SESSION, JSON.stringify({ access_token: data.access_token, refresh_token: data.refresh_token, user }));
    return user;
  }

  async function signOut() {
    const session = await read(SESSION);
    await storage.set(SESSION, '');
    await storage.set(PENDING, '');
    user = null;
    if (!session?.refresh_token) return;
    try {
      const fresh = await request('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
      await request('logout?scope=local', {}, fresh.access_token);
    } catch { /* sessão local já removida */ }
  }

  // O Supabase troca o refresh token a cada uso: uma renovação por vez, gravada antes de usar.
  async function accessToken() {
    const session = await read(SESSION);
    if (!session?.access_token) throw Error('Entre na sua conta para continuar.');
    let expires = 0;
    try { expires = JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000; } catch { /* renova */ }
    if (expires - Date.now() > 60000) return session.access_token;
    refreshing ||= request('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
      .then(async data => {
        if ((await read(SESSION))?.refresh_token !== session.refresh_token) throw Error('A sessão mudou. Tente de novo.');
        await storage.set(SESSION, JSON.stringify({ access_token: data.access_token, refresh_token: data.refresh_token, user: session.user }));
        return data.access_token;
      })
      .finally(() => { refreshing = null; });
    return refreshing;
  }

  return { load, signIn, handleUrl, signOut, accessToken, user: () => user };
}
