import test from 'node:test';
import assert from 'node:assert/strict';
import { askAssistant, assistantContext, localAnswer, setGroqKeyProvider, validateGroqKey, ASSISTANT_MODELS } from '../finance-assistant.mjs';

const overview = {
  month: '2026-11',
  totals: { incomeCents: 500000, expenseCents: 320000, netCents: 180000 },
  comparison: { hasData: false },
  categories: [{ name: 'Moradia', amountCents: 150000, percent: 46.9 }, { name: 'Alimentação', amountCents: 90000, percent: 28.1 }],
  budgets: [], recurring: { monthlyCents: 5000, items: [{ merchant: 'LOJA SECRETA' }] }, upcoming: { totalCents: 20000 },
  transactions: [{ description: 'PIX para Maria Souza', accountName: 'Conta 12345' }],
  topDestinations: [{ name: 'Maria Souza' }], incomeSources: [{ name: 'Empresa Sigilosa' }]
};
const KEY = 'gsk_chave_de_teste_1234567890';
const reply = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });
const answered = text => reply(200, { choices: [{ message: { content: text } }] });
test.afterEach(() => setGroqKeyProvider(() => ''));

test('o resumo enviado não leva lançamentos, nomes nem contas', () => {
  const context = assistantContext(overview, { balanceCents: 100000 });
  assert.match(context, /Moradia/);
  assert.match(context, /1\.500,00/);
  assert.doesNotMatch(context, /Maria|SECRETA|Sigilosa|12345|PIX/);
});

test('sem chave o Kito responde os maiores gastos e pede a IA para o resto', async () => {
  setGroqKeyProvider(() => '');
  const result = await askAssistant({ question: 'No que gastei mais?', overview, fetcher: () => assert.fail('não pode chamar a rede') });
  assert.equal(result.source, 'kito');
  assert.match(result.answer, /1\. Moradia/);
  await assert.rejects(() => askAssistant({ question: 'Vale investir em ações?', overview }), /conectar a IA/);
  assert.equal(localAnswer('Quanto devo investir?', overview), null);
});

test('com chave envia só o resumo e passa ao modelo reserva se o primeiro sair do ar', async () => {
  setGroqKeyProvider(() => KEY);
  const sent = [];
  const fetcher = async (url, options) => {
    sent.push(JSON.parse(options.body));
    return sent.length === 1 ? reply(404) : answered('**Cabe** no mês.');
  };
  const result = await askAssistant({ question: 'Posso investir?', overview, fetcher });
  assert.deepEqual(result, { answer: 'Cabe no mês.', suggestions: [], source: 'groq' });
  assert.deepEqual(sent.map(body => body.model), ASSISTANT_MODELS);
  assert.doesNotMatch(JSON.stringify(sent), /Maria|12345|gsk_/);
});

test('erros do Groq viram mensagens claras e não repetem o pedido', async () => {
  setGroqKeyProvider(() => KEY);
  for (const [status, expected] of [[401, /recusou a chave/], [429, /limite grátis/], [500, /erro 500/]]) {
    let calls = 0;
    await assert.rejects(() => askAssistant({ question: 'Oi?', overview, fetcher: async () => { calls++; return reply(status); } }), expected);
    assert.equal(calls, 1);
  }
  await assert.rejects(() => askAssistant({ question: 'x'.repeat(401), overview }), /400 caracteres/);
});

test('a chave é conferida antes de ser guardada', async () => {
  await assert.rejects(() => validateGroqKey('curta', { fetcher: () => assert.fail('não pode chamar') }), /chave inteira/);
  await assert.rejects(() => validateGroqKey(KEY, { fetcher: async () => reply(401) }), /recusou/);
  assert.equal(await validateGroqKey(` ${KEY} `, { fetcher: async () => reply(200) }), KEY);
});

test('as sugestões de continuação saem da resposta e o histórico volta para a IA', async () => {
  const { splitSuggestions, askAssistant, setGroqKeyProvider } = await import('../finance-assistant.mjs');
  const parsed = splitSuggestions('Cabe sim.\nSUGESTOES: E se eu parcelar em 3x? | Vale um capacete junto? | Como guardo para o seguro?');
  assert.equal(parsed.answer, 'Cabe sim.');
  assert.deepEqual(parsed.suggestions, ['E se eu parcelar em 3x?', 'Vale um capacete junto?', 'Como guardo para o seguro?']);
  assert.deepEqual(splitSuggestions('Só a resposta.').suggestions, []);
  setGroqKeyProvider(() => 'gsk_' + 'a'.repeat(30));
  let sent;
  const fetcher = async (_url, init) => { sent = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Ok.\nSUGESTOES: Dá para parcelar? | Vale esperar? | Quanto guardar?' } }] }) }; };
  const overview = { month: '2026-12', totals: { incomeCents: 1, expenseCents: 1, netCents: 0 } };
  const result = await askAssistant({ question: 'E o capacete?', overview, history: [{ question: 'Quero uma bicicleta', answer: 'Cabe no mês.' }, { question: 1, answer: '' }], fetcher });
  assert.equal(result.suggestions.length, 3);
  assert.equal(sent.messages.at(-3).content, 'Quero uma bicicleta');
  assert.equal(sent.messages.at(-1).content, 'E o capacete?');
  setGroqKeyProvider(() => undefined);
});
