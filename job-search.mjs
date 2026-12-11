import { findExisting, ingest, startRun, finishRun } from './core.mjs';
import { getJobPreferences, getProfile } from './hub.mjs';
import { assessJob, containsTerm, fold, isJunk, remoteEligible } from './job-match.mjs';
import { prepareApplication } from './application-prep.mjs';
import { resolveJobPreferences, searchTerms } from './job-preferences.mjs';
import { expandKeywords } from './job-terms.mjs';
import { SOURCES, USER_AGENT, plainText } from './job-sources/index.mjs';

const MAX_ADDED_PER_RUN = 25;
const MAX_VERIFICATIONS_PER_SOURCE = 20;
const VERIFY_CONCURRENCY = 4;
// Uma empresa não enche a fila sozinha (há quem publique a mesma vaga dezenas de vezes).
const MAX_PER_COMPANY = 2;
const PAGE_TIMEOUT_MS = 10000;
const ERROR_RETRY_MS = 60_000;
// Guarda a última consulta de cada fonte. Falhas liberam nova tentativa em pouco tempo.
const lastQueried = new Map();

function comparableTitle(value) {
  return plainText(value).normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[‘’]/g, "'").replace(/[–—]/g, '-')
    .replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

// Confirma o anúncio público antes de registrar a vaga como verificada.
// Devolve { url, method: 'page' | 'api', detail } ou null.
// - 'page': a página abriu e mostra o título da vaga.
// - 'api': só para fontes com apiEvidence. A página não pôde ser lida (bloqueio,
//   redirecionamento ou conteúdo montado por JavaScript), mas a listagem oficial da
//   fonte, consultada agora, é a evidência. Anúncio removido (404/410) nunca entra.
async function verifyListing(fetchImpl, source, job) {
  let url;
  try { url = new URL(job.url); } catch { return null; }
  if (url.protocol !== 'https:' || !source.hosts.includes(url.hostname.toLowerCase())) return null;
  const fallback = detail => source.apiEvidence ? { url: url.href, method: 'api', detail } : null;
  let page;
  try {
    page = await fetchImpl(url.href, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      redirect: source.apiEvidence ? 'manual' : 'error', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS)
    });
  } catch {
    return fallback('página sem resposta');
  }
  if (page.status === 404 || page.status === 410) return null;
  if (!page.ok) {
    return fallback(page.status >= 300 && page.status < 400 ? 'página redireciona para o site da empresa' : `página respondeu HTTP ${page.status}`);
  }
  const expected = comparableTitle(job.title);
  let body = '';
  try { body = await page.text(); } catch { return fallback('página ilegível'); }
  if (expected && comparableTitle(body).includes(expected)) return { url: url.href, method: 'page', detail: '' };
  return fallback('título não aparece no HTML da página');
}

// Motivos do diagnóstico. OFF_AREA é o caso comum e não gera amostra (seria ruído).
export const REASONS = Object.freeze({
  INCOMPLETE: 'Anúncio sem cargo, empresa ou link',
  OFF_AREA: 'Cargo fora das suas áreas',
  REMOTE_REGION: 'Remota, mas não aceita candidatos do Brasil',
  REMOTE_ONLY: 'Presencial (você escolheu só remotas)',
  ONSITE_REGION: 'Presencial fora das suas cidades',
  REPEATED: 'Repetida em outra fonte',
  JUNK: 'Anúncio genérico ou fora do trabalho na área',
  COMPANY_LIMIT: 'Já há vagas desta empresa nesta busca',
  SOURCE_LIMIT: 'Limite de conferências por fonte nesta busca',
  RUN_LIMIT: 'Limite de vagas novas por busca',
  UNVERIFIED: 'Anúncio removido ou não confirmado',
  ALREADY: 'Já estava no Kito'
});

// Pré-triagem barata, antes de abrir a página do anúncio. Devolve '' ou o motivo.
function candidate(job, preferences, keywords, localities, source) {
  if (!job.title || !job.company || !job.url) return REASONS.INCOMPLETE;
  // O cargo precisa citar uma das áreas escolhidas ou um cargo equivalente; menções soltas
  // na descrição geram ruído. Fontes com categorias de cargo específicas (tagMatch) também
  // valem pela categoria; categorias amplas ("Design", "Marketing") não.
  const title = fold(job.title);
  const tags = source?.tagMatch ? fold((job.tags || []).join(' | ')).replace(/-/g, ' ') : '';
  if (!keywords.some(term => containsTerm(title, term) || (tags && containsTerm(tags, term)))) return REASONS.OFF_AREA;
  if (isJunk(job.title, job.description)) return REASONS.JUNK;
  if (job.remote) return remoteEligible(job.location, preferences.remote_eligibility) ? '' : REASONS.REMOTE_REGION;
  if (preferences.remote_only) return REASONS.REMOTE_ONLY;
  // Vagas presenciais só entram quando ficam numa região escolhida.
  const place = fold(job.location);
  return localities.some(term => place.includes(term)) ? '' : REASONS.ONSITE_REGION;
}

// Junta os motivos de exclusão da busca: contagem por motivo e amostras das vagas da
// área do usuário que ficaram de fora (para ele ajustar as preferências).
function diagnostics() {
  const counts = new Map();
  const samples = [];
  const sampled = new Set();
  return {
    skip(entry, reason, job = null, source = null) {
      entry.excluded++;
      counts.set(reason, (counts.get(reason) || 0) + 1);
      const key = job ? `${fold(job.company)}|${comparableTitle(job.title)}` : '';
      if (job && source && reason !== REASONS.OFF_AREA && reason !== REASONS.INCOMPLETE && samples.length < 40 && !sampled.has(key)) {
        sampled.add(key);
        samples.push({ title: String(job.title).slice(0, 160), company: String(job.company).slice(0, 120), source: source.name,
          url: String(job.url).slice(0, 500), location: String(job.location || '').slice(0, 120), reason: String(reason).slice(0, 200) });
      }
    },
    count(reason) { counts.set(reason, (counts.get(reason) || 0) + 1); },
    result() {
      return { reasons: [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count), samples };
    }
  };
}

// Erro de configuração (sem palavras-chave ou sem fontes): repetir não adianta.
const configError = message => Object.assign(Error(message), { code: 'config' });
let running = false;
export const isSearchRunning = () => running;

// Uma busca por vez: manual e automática compartilham o mesmo limite das fontes.
export async function searchJobs(options = {}) {
  if (running) throw Object.assign(Error('Uma busca de vagas já está em andamento. Aguarde ela terminar.'), { code: 'busy' });
  running = true;
  try { return await runSearch(options); }
  finally { running = false; }
}

async function runSearch({ fetchImpl = fetch, preferences = getJobPreferences(), at = new Date(), minIntervalMs = null, trigger = 'manual' } = {}) {
  const prefs = resolveJobPreferences(preferences);
  const userTerms = searchTerms(prefs.keywords);
  const keywords = expandKeywords(userTerms).map(entry => entry.term);
  if (!keywords.length) {
    throw configError('Defina áreas e palavras-chave em Configurações → Preferências de vagas antes de buscar.');
  }
  const localities = searchTerms(prefs.localities).map(fold);
  const enabled = SOURCES.filter(source => prefs.sources.includes(source.id));
  if (!enabled.length) throw configError('Ative ao menos uma fonte de vagas nas preferências.');
  const label = trigger === 'auto' ? 'Busca automática diária' : 'Busca manual pelo Kito';
  const runId = startRun(`${label} · ${enabled.map(source => source.name).join(', ')}`);
  const totals = { found: 0, added: 0, duplicates: 0, excluded: 0 };
  const diag = diagnostics();
  const report = enabled.map(source => ({ id: source.id, name: source.name, found: 0, added: 0, duplicates: 0, excluded: 0, error: '', skipped: false }));
  try {
    const listings = await Promise.all(enabled.map(async (source, index) => {
      const entry = report[index];
      const interval = minIntervalMs ?? source.cooldownMs;
      const previous = lastQueried.get(source.id);
      const wait = previous?.ok ? interval : Math.min(interval, ERROR_RETRY_MS);
      if (previous && at.getTime() - previous.time < wait) {
        entry.skipped = true;
        entry.error = 'Consultada há pouco. Tente novamente mais tarde.';
        return [];
      }
      try {
        const brazil = /\bbra[sz]il\b/i.test(prefs.remote_eligibility);
        const jobs = await source.list(fetchImpl, { terms: userTerms, brazil });
        lastQueried.set(source.id, { time: at.getTime(), ok: true });
        entry.found = jobs.length;
        return jobs;
      } catch (error) {
        lastQueried.set(source.id, { time: at.getTime(), ok: false });
        entry.error = error.message || 'Falha ao consultar a fonte.';
        return [];
      }
    }));
    totals.found = report.reduce((sum, entry) => sum + entry.found, 0);
    const queried = report.filter(entry => !entry.skipped);
    if (queried.length && queried.every(entry => entry.error)) {
      throw Error(`Nenhuma fonte de vagas respondeu. ${queried.map(entry => `${entry.name}: ${entry.error}`).join(' ')}`);
    }

    // Avalia tudo antes de abrir qualquer página: assim os limites ficam com as melhores.
    const checkedAt = at.toISOString();
    const build = (source, job, url, evidence) => {
      const location = job.remote ? `Remoto · ${job.location || 'local não informado'}` : job.location;
      const original = {
        company: job.company, title: job.title, source: source.name,
        source_url: url, application_url: job.apply_url || url,
        location, remote: job.remote, contract_type: job.contract_type || (job.remote ? 'Remoto' : ''),
        compensation: job.compensation, tags: job.tags, posted_at: job.posted_at,
        requirements: job.description.slice(0, 2000) || 'Ver requisitos no anúncio original.',
        description: job.description,
        match_reason: 'Avaliação automática pendente.',
        channel: 'form',
        verification: {
          status: 'verified', checked_at: checkedAt,
          notes: `${evidence} A fonte informa localização "${job.location || 'não informada'}". Confirme os demais requisitos com o recrutador.`
        }
      };
      return prepareApplication(original, { portfolio: prefs.portfolio_url, profileSummary: prefs.profile_summary, profileSummaryEn: prefs.profile_summary_en, name: getProfile().name });
    };

    const ranked = [];
    enabled.forEach((source, index) => {
      const entry = report[index];
      for (const job of listings[index]) {
        const reason = candidate(job, prefs, keywords, localities, source);
        if (reason) { diag.skip(entry, reason, job, source); continue; }
        const prepared = build(source, job, job.url, 'Pré-avaliação antes da conferência.');
        // O que já está no Kito (ou foi descartado) não ocupa o lugar de vaga nova.
        let known = null;
        try { known = findExisting(prepared); } catch { /* link inválido: a conferência recusa adiante */ }
        if (known) { entry.duplicates++; diag.count(REASONS.ALREADY); continue; }
        const draft = assessJob(prepared, at, prefs);
        if (!draft.accepted) { diag.skip(entry, draft.reason, job, source); continue; }
        ranked.push({ source, entry, job, score: draft.score });
      }
    });
    ranked.sort((a, b) => b.score - a.score || String(b.job.posted_at || '').localeCompare(String(a.job.posted_at || '')));

    // Mesma vaga publicada em mais de uma fonte entra uma única vez.
    const seen = new Set();
    const perCompany = new Map();
    const perSource = new Map();
    const queue = [];
    for (const item of ranked) {
      const { source, entry, job } = item;
      const company = fold(job.company_group || job.company).replace(/[^a-z0-9]+/g, ' ').trim();
      // Códigos internos entre parênteses ("(BBS935)") não tornam a vaga diferente.
      const signature = `${company}|${comparableTitle(job.title.replace(/\([^)]*\d[^)]*\)/g, ''))}`;
      if (seen.has(signature)) { entry.duplicates++; diag.count(REASONS.REPEATED); continue; }
      seen.add(signature);
      if ((perCompany.get(company) || 0) >= MAX_PER_COMPANY) { diag.skip(entry, REASONS.COMPANY_LIMIT, job, source); continue; }
      if ((perSource.get(source.id) || 0) >= MAX_VERIFICATIONS_PER_SOURCE) { diag.skip(entry, REASONS.SOURCE_LIMIT, job, source); continue; }
      perCompany.set(company, (perCompany.get(company) || 0) + 1);
      perSource.set(source.id, (perSource.get(source.id) || 0) + 1);
      queue.push(item);
    }

    await mapLimit(queue, VERIFY_CONCURRENCY, async ({ source, entry, job }) => {
      if (totals.added >= MAX_ADDED_PER_RUN) { diag.skip(entry, REASONS.RUN_LIMIT, job, source); return; }
      const verified = await verifyListing(fetchImpl, source, job);
      if (!verified) { diag.skip(entry, REASONS.UNVERIFIED, job, source); return; }
      const evidence = verified.method === 'page'
        ? `Anúncio individual aberto em ${source.name} em ${checkedAt} e título confirmado na página pública.`
        : `Vaga presente na listagem oficial de ${source.name} consultada em ${checkedAt}. A página do anúncio não pôde ser conferida automaticamente (${verified.detail}); abra o link e confirme antes de aprovar.`;
      const prepared = build(source, job, verified.url, evidence);
      const assessment = assessJob(prepared, at, prefs);
      if (!assessment.accepted) { diag.skip(entry, assessment.reason, job, source); return; }
      prepared.match_reason = assessment.highlights.length
        ? `${assessment.highlights.join(' · ')}. Confira os requisitos antes de candidatar-se.`
        : 'Compatível com as preferências salvas. Confira os requisitos antes de candidatar-se.';
      if (totals.added >= MAX_ADDED_PER_RUN) { diag.skip(entry, REASONS.RUN_LIMIT, job, source); return; }
      const result = ingest({ ...prepared, match_score: assessment.score,
        match_highlights: { highlights: assessment.highlights, matched_keywords: assessment.matched_keywords } });
      if (result.created) { entry.added++; totals.added++; }
      else { entry.duplicates++; diag.count(REASONS.ALREADY); }
    });

    totals.duplicates = report.reduce((sum, entry) => sum + entry.duplicates, 0);
    totals.excluded = report.reduce((sum, entry) => sum + entry.excluded, 0);
    const notes = report.map(entry => entry.error
      ? `${entry.name}: ${entry.error}`
      : `${entry.name}: ${entry.added} novas, ${entry.duplicates} repetidas, ${entry.excluded} fora do perfil`).join(' · ');
    const answered = report.filter(entry => !entry.error).map(entry => entry.name);
    const result = {
      ...totals,
      source: answered.join(', ') || 'nenhuma fonte',
      sources: report.map(({ id, name, found, added, duplicates, excluded, error, skipped }) => ({ id, name, found, added, duplicates, excluded, error, skipped })),
      diagnostics: diag.result(),
      trigger
    };
    finishRun(runId, 'completed', totals.found, totals.added, notes,
      { sources: result.sources, diagnostics: result.diagnostics, trigger, duplicates: totals.duplicates, excluded: totals.excluded });
    return result;
  } catch (error) {
    finishRun(runId, 'failed', totals.found, totals.added, `${label}: ${error.message}`);
    throw error;
  }
}

// Apenas para testes: esquece as consultas recentes.
export function resetSearchThrottle() { lastQueried.clear(); }
