// Assistente de finanças: o Kito calcula os números e o Groq só os explica.
// A chave de cada pessoa fica no processo principal; para fora vão apenas totais e categorias.

const BASE = 'https://api.groq.com/openai/v1';
// Modelos de produção do Groq, em ordem de preferência. Se um sair do ar, o próximo responde.
export const ASSISTANT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
const TIMEOUT_MS = 30_000;
const MAX_QUESTION = 400;

let keyProvider = () => process.env.GROQ_API_KEY;
export function setGroqKeyProvider(provider) { keyProvider = provider; }
const currentKey = () => String(keyProvider() || '').trim();
export const assistantStatus = () => ({ configured: Boolean(currentKey()) });

export class AssistantError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((cents || 0) / 100);
const percent = value => `${Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const monthName = month => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00`));

// Escolhe campo a campo o que sai do computador. Lançamentos, nomes de pessoas e lojas,
// bancos, contas e identificadores nunca entram: nomes de Pix são dados de terceiros e
// também poderiam trazer instruções escondidas para a IA.
export function assistantContext(overview, { balanceCents = null, today = new Date() } = {}) {
  const { month, totals, comparison = {}, averages = {}, categories = [], budgets = [], recurring = {}, upcoming = {} } = overview;
  const average = averages.last6 || averages.last3;
  const partial = month === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const lines = [
    `Mês analisado: ${monthName(month)}${partial ? ` (em andamento, hoje é dia ${today.getDate()})` : ''}`,
    `Entrou: ${money(totals.incomeCents)}`,
    `Saiu: ${money(totals.expenseCents)}`,
    `Resultado: ${money(totals.netCents)}`,
    comparison.hasData ? `Mês anterior: entrou ${money(comparison.incomeCents)}, saiu ${money(comparison.expenseCents)}` : 'Sem dados do mês anterior',
    average ? `Média dos meses anteriores: entrou ${money(average.incomeCents)}, saiu ${money(average.expenseCents)}, sobrou ${money(average.netCents)}` : 'Sem média de meses anteriores',
    balanceCents == null ? 'Saldo em conta: não informado' : `Saldo em conta hoje: ${money(balanceCents)}`,
    `Ainda a pagar (contas e assinaturas previstas): ${money(upcoming.totalCents)}`,
    `Assinaturas e recorrências: ${money(recurring.monthlyCents)} por mês`,
    'Gastos por categoria:',
    ...(categories.length ? categories.slice(0, 10).map(c => `- ${c.name}: ${money(c.amountCents)} (${percent(c.percent)})`) : ['- nenhum gasto registrado'])
  ];
  if (budgets.length) lines.push('Orçamentos:', ...budgets.slice(0, 10).map(b => `- ${b.name}: ${money(b.spentCents)} de ${money(b.limitCents)}`));
  return lines.join('\n');
}

// Resposta calculada pelo próprio Kito, usada quando não há chave.
export function localAnswer(question, overview) {
  const text = String(question).toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '');
  if (!/(gast|despesa|saiu)/.test(text) || !/(mais|maior|onde|que|quanto)/.test(text) || /invest/.test(text)) return null;
  const categories = overview.categories || [];
  if (!categories.length) return `Não há gastos registrados em ${monthName(overview.month)}.`;
  return [`Em ${monthName(overview.month)} saíram ${money(overview.totals.expenseCents)}. Os maiores gastos:`,
    ...categories.slice(0, 3).map((c, i) => `${i + 1}. ${c.name}: ${money(c.amountCents)} (${percent(c.percent)})`)].join('\n');
}

const SYSTEM = `Você é o assistente de finanças do Kito. Responda em português do Brasil, em texto simples (sem Markdown, sem tabelas), com no máximo 120 palavras.
Use somente os números do resumo. Nunca invente valores. Você não sabe a Selic, o CDI, cotações nem notícias de hoje: se precisar, diga para a pessoa conferir.
Quando perguntarem sobre um investimento ou uma compra, dê sua opinião considerando se há sobra no mês, contas ainda a pagar, reserva de emergência e o risco, e termine com a frase "Isto não é uma recomendação profissional.".
Se a pergunta não for sobre dinheiro, diga que você só ajuda com finanças.
Depois da resposta, em uma última linha separada, escreva exatamente neste formato: SUGESTOES: pergunta 1 | pergunta 2 | pergunta 3
São 3 perguntas curtas (até 60 caracteres), escritas como a pessoa perguntaria, que continuam o MESMO assunto da conversa e não repetem o que já foi perguntado.`;

async function groq(path, key, body, fetcher) {
  try {
    return await fetcher(`${BASE}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error'
    });
  } catch {
    throw new AssistantError('Não foi possível falar com o Groq. Verifique a internet e tente de novo.');
  }
}

function failure(status) {
  if (status === 401 || status === 403) return new AssistantError('O Groq recusou a chave. Confira ou crie uma nova.', 422);
  if (status === 429) return new AssistantError('O limite grátis do Groq foi atingido. Tente de novo em alguns minutos.', 429);
  return new AssistantError(`O Groq não conseguiu responder agora (erro ${status}).`);
}

// Confere a chave antes de guardá-la. Listar modelos não gasta a cota de perguntas.
export async function validateGroqKey(key, { fetcher = fetch } = {}) {
  const value = String(key || '').trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(value)) throw new AssistantError('Cole a chave inteira do Groq (começa com gsk_).', 422);
  const response = await groq('/models', value, null, fetcher);
  if (!response.ok) throw failure(response.status);
  return value;
}

// Separa as sugestões de continuação que a IA coloca na última linha.
export function splitSuggestions(raw) {
  const match = /\n?[ \t]*SUGEST(?:Õ|O)ES?\s*:\s*([^\n]+)\s*$/i.exec(raw);
  const answer = (match ? raw.slice(0, match.index) : raw).trim();
  const suggestions = match
    ? match[1].split('|').map(item => item.replace(/^[\s"'\-•\d.)]+|["']+$/g, '').trim()).filter(item => item.length >= 8 && item.length <= 80 && item.endsWith('?')).slice(0, 3)
    : [];
  return { answer, suggestions };
}

// Só as duas últimas trocas voltam para a IA, com tamanho limitado: o resto do cliente é ignorado.
function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-2).map(turn => ({
    question: String(turn?.question || '').slice(0, MAX_QUESTION),
    answer: String(turn?.answer || '').slice(0, 1500)
  })).filter(turn => turn.question && turn.answer);
}

export async function askAssistant({ question, overview, balanceCents = null, history = [], fetcher = fetch }) {
  const text = String(question || '').trim();
  if (!text) throw new AssistantError('Escreva sua pergunta.', 422);
  if (text.length > MAX_QUESTION) throw new AssistantError(`Resuma a pergunta em até ${MAX_QUESTION} caracteres.`, 422);
  const key = currentKey();
  if (!key) {
    const answer = localAnswer(text, overview);
    if (answer) return { answer, suggestions: [], source: 'kito' };
    throw new AssistantError('Para essa pergunta é preciso conectar a IA. Clique em "Conectar IA grátis".', 422);
  }
  const messages = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `Resumo financeiro:\n${assistantContext(overview, { balanceCents })}` },
    ...cleanHistory(history).flatMap(turn => [{ role: 'user', content: turn.question }, { role: 'assistant', content: turn.answer }]),
    { role: 'user', content: text }
  ];
  let status = 0;
  for (const model of ASSISTANT_MODELS) {
    const response = await groq('/chat/completions', key, {
      model, messages, temperature: 0.3, max_completion_tokens: 1200, reasoning_effort: 'low', include_reasoning: false
    }, fetcher);
    status = response.status;
    // 404 ou 400 com modelo desativado: tenta o próximo. Os outros erros valem para qualquer modelo.
    if (status === 404 || status === 400) continue;
    if (!response.ok) throw failure(status);
    const data = await response.json().catch(() => null);
    const raw = String(data?.choices?.[0]?.message?.content || '').replace(/\*\*|__|^#+\s*/gm, '').trim();
    const { answer, suggestions } = splitSuggestions(raw);
    if (!answer) throw new AssistantError('O Groq respondeu vazio. Pergunte de novo.');
    return { answer: answer.slice(0, 3000), suggestions, source: 'groq' };
  }
  throw failure(status);
}
