import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createCloudAuth, CLOUD_URL, publicUser } from '../cloud.mjs';

const user = { id: 'u1', email: 'a@b.com', user_metadata: { full_name: 'Ana' }, app_metadata: { provider: 'github' } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

function setup({ respond, visit, ...options } = {}) {
  let session = null;
  const calls = [];
  const auth = createCloudAuth({
    port: 0,
    readSession: () => session,
    writeSession: value => { session = value; },
    fetchImpl: async (url, init) => { calls.push({ url, body: JSON.parse(init.body), headers: init.headers }); return respond(url); },
    openBrowser: url => visit(new URL(url)),
    ...options
  });
  return { auth, calls, session: () => session };
}

test('login troca o código com PKCE e não expõe tokens', async () => {
  let authorize;
  const { auth, calls, session } = setup({
    respond: () => json({ access_token: 'at', refresh_token: 'rt', user }),
    visit: url => { authorize = url; setImmediate(() => fetch(`${url.searchParams.get('redirect_to')}?code=abc`)); }
  });
  const result = await auth.signIn('github');
  assert.equal(authorize.origin, CLOUD_URL);
  assert.equal(authorize.searchParams.get('provider'), 'github');
  assert.equal(calls[0].body.auth_code, 'abc');
  assert.equal(createHash('sha256').update(calls[0].body.code_verifier).digest('base64url'), authorize.searchParams.get('code_challenge'));
  assert.deepEqual(result, { user: publicUser(user) });
  assert.equal(session().refresh_token, 'rt');
  assert.doesNotMatch(JSON.stringify(auth.status()), /"at"|"rt"/);
});

test('recusa no provedor, falha na troca e tempo esgotado não salvam sessão', async () => {
  const denied = setup({ visit: url => setImmediate(() => fetch(`${url.searchParams.get('redirect_to')}?error=access_denied`)) });
  await assert.rejects(denied.auth.signIn('google'), /não foi autorizado/);
  const failed = setup({
    respond: () => json({ error_description: 'código inválido' }, 400),
    visit: url => setImmediate(() => fetch(`${url.searchParams.get('redirect_to')}?code=x`))
  });
  await assert.rejects(failed.auth.signIn('google'), /código inválido/);
  const slow = setup({ visit: () => {}, timeoutMs: 30 });
  await assert.rejects(slow.auth.signIn('google'), /tempo/);
  for (const each of [denied, failed, slow]) assert.equal(each.session(), null);
  await assert.rejects(slow.auth.signIn('facebook'), /inválido/);
});

test('sair apaga a sessão local mesmo sem internet', async () => {
  let offline = false;
  const { auth, session } = setup({
    respond: () => { if (offline) throw Error('offline'); return json({ access_token: 'at', refresh_token: 'rt', user }); },
    visit: url => setImmediate(() => fetch(`${url.searchParams.get('redirect_to')}?code=abc`))
  });
  await auth.signIn('github');
  offline = true;
  assert.deepEqual(await auth.signOut(), { user: null });
  assert.equal(session(), null);
});

test('excluir a conta só encerra a sessão quando o servidor confirma', async () => {
  let status = 404;
  const { auth, calls, session } = setup({
    respond: url => url.includes('/rpc/delete_my_account') ? json(null, status) : json({ access_token: 'at', refresh_token: 'rt', user }),
    visit: url => setImmediate(() => fetch(`${url.searchParams.get('redirect_to')}?code=abc`))
  });
  await auth.signIn('google');
  const token = `a.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.c`;
  Object.assign(session(), { access_token: token });
  await assert.rejects(auth.deleteAccount(), /Nada foi apagado/);
  assert.ok(session(), 'falha não desconecta');
  status = 200;
  assert.deepEqual(await auth.deleteAccount(), { user: null });
  assert.equal(session(), null);
  assert.equal(calls.at(-1).headers.Authorization, `Bearer ${token}`);
});
