import { ingest, startRun, finishRun } from './core.mjs';
import { getJobPreferences } from './hub.mjs';
import { assessJob, containsTerm, fold, remoteEligible } from './job-match.mjs';
import { prepareApplication } from './application-prep.mjs';
import { resolveJobPreferences, searchTerms } from './job-preferences.mjs';
import { SOURCES, USER_AGENT, plainText } from './job-sources/index.mjs';

const MAX_ADDED_PER_RUN = 10;
const MAX_VERIFICATIONS_PER_SOURCE = 15;
const VERIFY_CONCURRENCY = 4;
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
async function verifyListing(fetchImpl, source, job) {
  let url;
  try { url = new URL(job.url); } catch { return null; }
  if (url.protocol !== 'https:' || !source.hosts.includes(url.hostname.toLowerCase())) return null;
  try {
    const page = await fetchImpl(url.href, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      redirect: 'error', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS)
    });
    if (!page.ok) return null;
    const expected = comparableTitle(job.title);
    if (!expected || !comparableTitle(await page.text()).includes(expected)) return null;
    return url.href;
  } catch {
    return null;
  }
}

// Pré-triagem barata, antes de abrir a página do anúncio.
function candidate(job, preferences, keywords, localities) {
  if (!job.title || !job.company || !job.url) return false;
  // O cargo precisa citar uma das áreas escolhidas; menções soltas na descrição geram ruído.
  const title = fold(job.title);
  if (!keywords.some(term => containsTerm(title, term))) return false;
  if (job.remote) return remoteEligible(job.location, preferences.remote_eligibility);
  if (preferences.remote_only) return false;
  // Vagas presenciais só entram quando ficam numa região escolhida.
  const place = fold(job.location);
  return localities.some(term => place.includes(term));
}

export async function searchJobs({ fetchImpl = fetch, preferences = getJobPreferences(), at = new Date(), minIntervalMs = null } = {}) {
  const prefs = resolveJobPreferences(preferences);
  const keywords = searchTerms(prefs.keywords).map(fold);
  if (!keywords.length) {
    throw Error('Defina áreas e palavras-chave em Configurações → Preferências de vagas antes de buscar.');
  }
  const localities = searchTerms(prefs.localities).map(fold);
  const enabled = SOURCES.filter(source => prefs.sources.includes(source.id));
  if (!enabled.length) throw Error('Ative ao menos uma fonte de vagas nas preferências.');
  const runId = startRun(`Busca manual pelo Kito · ${enabled.map(source => source.name).join(', ')}`);
  const totals = { found: 0, added: 0, duplicates: 0, excluded: 0 };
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
        const jobs = await source.list(fetchImpl);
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

    // Mesma vaga publicada em mais de uma fonte entra uma única vez.
    const seen = new Set();
    const queue = [];
    enabled.forEach((source, index) => {
      const entry = report[index];
      let selected = 0;
      for (const job of listings[index]) {
        if (!candidate(job, prefs, keywords, localities)) { entry.excluded++; continue; }
        const signature = `${fold(job.company).replace(/[^a-z0-9]+/g, ' ').trim()}|${comparableTitle(job.title)}`;
        if (seen.has(signature)) { entry.duplicates++; continue; }
        seen.add(signature);
        if (selected >= MAX_VERIFICATIONS_PER_SOURCE) { entry.excluded++; continue; }
        selected++;
        queue.push({ source, entry, job });
      }
    });

    await mapLimit(queue, VERIFY_CONCURRENCY, async ({ source, entry, job }) => {
      if (totals.added >= MAX_ADDED_PER_RUN) { entry.excluded++; return; }
      const verifiedUrl = await verifyListing(fetchImpl, source, job);
      if (!verifiedUrl) { entry.excluded++; return; }
      const checkedAt = at.toISOString();
      const location = job.remote ? `Remoto · ${job.location || 'local não informado'}` : job.location;
      const original = {
        company: job.company, title: job.title, source: source.name,
        source_url: verifiedUrl, application_url: verifiedUrl,
        location, remote: job.remote, contract_type: job.contract_type || (job.remote ? 'Remoto' : ''),
        compensation: job.compensation, tags: job.tags, posted_at: job.posted_at,
        requirements: job.description.slice(0, 2000) || 'Ver requisitos no anúncio original.',
        description: job.description,
        match_reason: 'Avaliação automática pendente.',
        channel: 'form',
        verification: {
          status: 'verified', checked_at: checkedAt,
          notes: `Anúncio individual aberto em ${source.name} em ${checkedAt} e título confirmado na página pública. A fonte informa localização "${job.location || 'não informada'}". Confirme os demais requisitos com o recrutador.`
        }
      };
      const prepared = prepareApplication(original, { portfolio: prefs.portfolio_url, profileSummary: prefs.profile_summary });
      const assessment = assessJob(prepared, at, prefs);
      if (!assessment.accepted) { entry.excluded++; return; }
      prepared.match_reason = assessment.highlights.length
        ? `${assessment.highlights.join(' · ')}. Confira os requisitos antes de candidatar-se.`
        : 'Compatível com as preferências salvas. Confira os requisitos antes de candidatar-se.';
      if (totals.added >= MAX_ADDED_PER_RUN) { entry.excluded++; return; }
      const result = ingest({ ...prepared, match_score: assessment.score,
        match_highlights: { highlights: assessment.highlights, matched_keywords: assessment.matched_keywords } });
      if (result.created) { entry.added++; totals.added++; }
      else entry.duplicates++;
    });

    totals.duplicates = report.reduce((sum, entry) => sum + entry.duplicates, 0);
    totals.excluded = report.reduce((sum, entry) => sum + entry.excluded, 0);
    const notes = report.map(entry => entry.error
      ? `${entry.name}: ${entry.error}`
      : `${entry.name}: ${entry.added} novas, ${entry.duplicates} repetidas, ${entry.excluded} fora do perfil`).join(' · ');
    finishRun(runId, 'completed', totals.found, totals.added, notes);
    const answered = report.filter(entry => !entry.error).map(entry => entry.name);
    return {
      ...totals,
      source: answered.join(', ') || 'nenhuma fonte',
      sources: report.map(({ id, name, found, added, duplicates, excluded, error, skipped }) => ({ id, name, found, added, duplicates, excluded, error, skipped }))
    };
  } catch (error) {
    finishRun(runId, 'failed', totals.found, totals.added, `Busca manual: ${error.message}`);
    throw error;
  }
}

// Apenas para testes: esquece as consultas recentes.
export function resetSearchThrottle() { lastQueried.clear(); }
