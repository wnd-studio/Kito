import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createCloudAuth, REDIRECT } from '../src/cloud.js';

function setup(status = 200) {
  const store = new Map(), calls = [];
  let opened;
  const auth = createCloudAuth({
    storage: { get: async key => store.get(key), set: async (key, value) => { store.set(key, value); } },
    openUrl: async url => { opened = new URL(url); },
    fetchImpl: async (url, init) => {
      calls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ access_token: 'at', refresh_token: 'rt', user: { id: '1', email: 'a@b.com', app_metadata: { provider: 'google' } } }), { status });
    }
  });
  return { auth, calls, store, opened: () => opened };
}

test('login no celular usa PKCE e guarda o usuário', async () => {
  const { auth, calls, store, opened } = setup();
  await auth.signIn('google');
  assert.equal(opened().searchParams.get('redirect_to'), REDIRECT);
  const user = await auth.handleUrl(`${REDIRECT}?code=abc`);
  assert.equal(user.email, 'a@b.com');
  assert.equal(calls[0].auth_code, 'abc');
  assert.equal(createHash('sha256').update(calls[0].code_verifier).digest('base64url'), opened().searchParams.get('code_challenge'));
  assert.equal(await auth.load().then(u => u.email), 'a@b.com');
  await auth.signOut();
  assert.equal(await auth.load(), null);
  assert.equal(store.get('kito.mobile.cloud.v1'), '');
});

test('retorno sem login pendente ou recusado não entra', async () => {
  const { auth, calls } = setup();
  assert.equal(await auth.handleUrl(`${REDIRECT}?code=abc`), null);
  assert.equal(await auth.handleUrl('https://exemplo.com/?code=abc'), null);
  await auth.signIn('github');
  await assert.rejects(auth.handleUrl(`${REDIRECT}?error=access_denied`), /não foi autorizado/);
  assert.equal(calls.length, 0);
  assert.equal(auth.user(), null);
});
