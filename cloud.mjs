// Login do Kito com Google ou GitHub pelo Supabase (PKCE + retorno em 127.0.0.1).
// Os tokens ficam só neste processo; a janela recebe apenas nome, e-mail e provedor.
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

// Endereço e chave "publishable" são públicos por definição; a proteção dos dados é o RLS do banco.
export const CLOUD_URL = 'https://qbjxkwpjvltueurwsbsp.supabase.co';
export const CLOUD_KEY = 'sb_publishable_rYO7Tgh9rtC5pY7HiyaazQ_aD9MFCAq';
export const CALLBACK_PORT = 4519;
const CALLBACK_PATH = '/auth/callback';
const PROVIDERS = new Set(['google', 'github']);
const WAIT_MS = 5 * 60 * 1000;

const base64url = buffer => buffer.toString('base64url');

export function publicUser(user) {
  if (!user) return null;
  const meta = user.user_metadata || {};
  return {
    id: String(user.id || ''),
    email: String(user.email || ''),
    name: String(meta.full_name || meta.name || meta.user_name || ''),
    provider: String(user.app_metadata?.provider || '')
  };
}

const page = message => `<!doctype html><meta charset="utf-8"><title>Kito</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#141615;color:#f2f2f2;font:16px system-ui"><p>${message}</p>`;

export function createCloudAuth({ readSession, writeSession, openBrowser, fetchImpl = fetch, port = CALLBACK_PORT, timeoutMs = WAIT_MS }) {
  let pending = null;
  let refreshing = null;

  async function authRequest(path, body, accessToken) {
    const response = await fetchImpl(`${CLOUD_URL}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: CLOUD_KEY, 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(20000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error_description || data.msg || data.message || `O servidor de login respondeu ${response.status}.`);
    return data;
  }

  const save = (data, known) => {
    if (!data.access_token || !data.refresh_token || !(data.user || known)) throw Error('Resposta de login incompleta.');
    const session = { access_token: data.access_token, refresh_token: data.refresh_token, user: data.user ? publicUser(data.user) : known };
    writeSession(session);
    return session;
  };

  // O Supabase troca o refresh token a cada uso: só uma renovação por vez, gravada antes de usar.
  async function accessToken() {
    const session = readSession();
    if (!session?.access_token) throw Error('Entre na sua conta para continuar.');
    let expires = 0;
    try { expires = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url')).exp * 1000; } catch { /* renova */ }
    if (expires - Date.now() > 60000) return session.access_token;
    refreshing ||= authRequest('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
      .then(data => {
        if (readSession()?.refresh_token !== session.refresh_token) throw Error('A sessão mudou. Tente de novo.');
        return save(data, session.user).access_token;
      })
      .finally(() => { refreshing = null; });
    return refreshing;
  }

  const status = () => ({ user: readSession()?.user || null });

  function cancel(reason = 'Login cancelado.') {
    pending?.finish(Error(reason));
  }

  function waitForCode(authorizeUrl) {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, `http://127.0.0.1:${port}`);
        const reply = (code, message) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' }); res.end(page(message)); };
        if (req.method !== 'GET' || url.pathname !== CALLBACK_PATH || req.headers.host !== `127.0.0.1:${server.address()?.port}`) return reply(404, 'Endereço inválido.');
        const code = url.searchParams.get('code');
        if (code) { reply(200, 'Pronto. Você já pode fechar esta aba e voltar para o Kito.'); finish(null, code); }
        else if (url.searchParams.get('error')) { reply(200, 'O login não foi concluído. Volte para o Kito e tente de novo.'); finish(Error('O login não foi autorizado.')); }
        else reply(400, 'Retorno de login incompleto.');
      });
      let done = false;
      const finish = (error, code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pending = null;
        server.close();
        server.closeIdleConnections?.();
        if (error) reject(error); else resolve(code);
      };
      const timer = setTimeout(() => finish(Error('O tempo para concluir o login acabou.')), timeoutMs);
      pending = { finish };
      server.once('error', error => finish(Error(error.code === 'EADDRINUSE' ? `A porta ${port} está em uso. Feche o outro programa e tente de novo.` : 'Não foi possível preparar o retorno do login.')));
      server.listen(port, '127.0.0.1', () => {
        const redirect = `http://127.0.0.1:${server.address().port}${CALLBACK_PATH}`;
        Promise.resolve(openBrowser(authorizeUrl(redirect))).catch(() => finish(Error('Não foi possível abrir o navegador.')));
      });
    });
  }

  async function signIn(provider) {
    if (!PROVIDERS.has(provider)) throw Error('Provedor de login inválido.');
    cancel('Um novo login foi iniciado.');
    const verifier = base64url(randomBytes(48));
    const challenge = base64url(createHash('sha256').update(verifier).digest());
    const code = await waitForCode(redirect => `${CLOUD_URL}/auth/v1/authorize?${new URLSearchParams({ provider, redirect_to: redirect, code_challenge: challenge, code_challenge_method: 's256' })}`);
    const session = save(await authRequest('token?grant_type=pkce', { auth_code: code, code_verifier: verifier }));
    return { user: session.user };
  }

  async function signOut() {
    cancel();
    const session = readSession();
    writeSession(null);
    if (session?.refresh_token) {
      // Renova antes de sair para o servidor conseguir invalidar a sessão. Sem internet, a saída local já vale.
      try {
        const fresh = await authRequest('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
        await authRequest('logout?scope=local', {}, fresh.access_token);
      } catch { /* sessão local já removida */ }
    }
    return { user: null };
  }

  // Apaga a conta e a cópia no servidor (função de supabase/schema.sql). Os dados locais ficam.
  async function deleteAccount() {
    const response = await fetchImpl(`${CLOUD_URL}/rest/v1/rpc/delete_my_account`, {
      method: 'POST',
      headers: { apikey: CLOUD_KEY, Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(20000)
    });
    if (response.status === 404) throw Error('A exclusão da conta ainda não está disponível. Nada foi apagado.');
    if (!response.ok) throw Error(`Não foi possível excluir a conta (${response.status}). Nada foi apagado.`);
    cancel();
    writeSession(null);
    return { user: null };
  }

  return { status, signIn, signOut, cancel, accessToken, deleteAccount };
}
