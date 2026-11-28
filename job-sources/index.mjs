// Adaptadores das fontes públicas de vagas. Cada adaptador consulta uma única API JSON
// (sem chave), valida o formato e devolve vagas normalizadas. Falhas ficam isoladas por fonte.
export const USER_AGENT = 'Kito-Desktop';
const API_TIMEOUT_MS = 25000;

export class SourceError extends Error {}

export function plainText(html) {
  return String(html || '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(?:p|li|h\d|div)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code) => {
      const point = code.toLowerCase().startsWith('x') ? parseInt(code.slice(1), 16) : parseInt(code, 10);
      return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point) : ' ';
    })
    .replace(/&(?:nbsp|amp|quot|apos|rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip);/gi, entity => ({
      '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&apos;': "'",
      '&rsquo;': "'", '&lsquo;': "'", '&rdquo;': '"', '&ldquo;': '"',
      '&ndash;': '-', '&mdash;': '-', '&hellip;': '...'
    })[entity.toLowerCase()])
    .replace(/\s+/g, ' ').trim();
}

const text = (value, limit = 300) => plainText(value).slice(0, limit);
const list = value => Array.isArray(value) ? value.map(item => String(item ?? '').trim()).filter(Boolean) : [];
const isoDate = value => {
  if (value === null || value === undefined || value === '') return null;
  const time = typeof value === 'number' ? (value < 1e12 ? value * 1000 : value) : Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
const amount = value => Number.isFinite(Number(value)) && Number(value) > 0
  ? Math.round(Number(value)).toLocaleString('pt-BR') : '';
function salaryRange(min, max, currency = 'USD', period = '') {
  const low = amount(min), high = amount(max);
  if (!low && !high) return '';
  const symbol = { USD: 'US$', BRL: 'R$', EUR: '€', GBP: '£' }[String(currency || 'USD').toUpperCase()] || String(currency).toUpperCase();
  const range = low && high && low !== high ? `${low}–${high}` : (low || high);
  const per = /year|annual|ano/i.test(period) ? '/ano' : /month|mes/i.test(period) ? '/mês' : /hour|hora/i.test(period) ? '/hora' : '';
  return `${symbol} ${range}${per}`;
}

async function getJson(fetchImpl, url) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      redirect: 'error', signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
  } catch {
    throw new SourceError('Fonte indisponível ou sem resposta.');
  }
  if (!response.ok) throw new SourceError(`Fonte de vagas indisponível (HTTP ${response.status}).`);
  try { return await response.json(); }
  catch { throw new SourceError('A fonte retornou dados inválidos.'); }
}

export const SOURCES = [
  {
    id: 'remotive', name: 'Remotive', hosts: ['remotive.com', 'www.remotive.com'],
    // A Remotive pede no máximo algumas consultas por dia.
    cooldownMs: 2 * 3600000,
    async list(fetchImpl) {
      const data = await getJson(fetchImpl, 'https://remotive.com/api/remote-jobs?limit=250');
      if (!Array.isArray(data?.jobs)) throw new SourceError('A fonte retornou dados inválidos.');
      return data.jobs.map(job => ({
        title: text(job.title, 200), company: text(job.company_name, 200), url: String(job.url || ''),
        location: text(job.candidate_required_location, 150), remote: true,
        contract_type: text(job.job_type, 100).replace(/_/g, ' ') || 'Remoto', compensation: text(job.salary, 200),
        description: plainText(job.description).slice(0, 8000), tags: list(job.tags).slice(0, 15),
        posted_at: isoDate(job.publication_date)
      }));
    }
  },
  {
    id: 'arbeitnow', name: 'Arbeitnow', hosts: ['www.arbeitnow.com', 'arbeitnow.com', 'www.arbeitnow.de', 'www.arbeitnow.fr', 'www.arbeitnow.ch', 'www.arbeitnow.nl', 'www.arbeitnow.at'], cooldownMs: 15 * 60000,
    async list(fetchImpl) {
      const records = [];
      let next = 'https://www.arbeitnow.com/api/job-board-api';
      for (let page = 0; next && page < 2; page++) {
        const url = new URL(next);
        if (url.protocol !== 'https:' || url.hostname !== 'www.arbeitnow.com' || url.pathname !== '/api/job-board-api') {
          throw new SourceError('A paginação da fonte retornou um endereço inválido.');
        }
        const data = await getJson(fetchImpl, url.href);
        if (!Array.isArray(data?.data)) throw new SourceError('A fonte retornou dados inválidos.');
        records.push(...data.data);
        next = typeof data.links?.next === 'string' ? data.links.next : null;
      }
      return records.map(job => ({
        title: text(job.title, 200), company: text(job.company_name, 200), url: String(job.url || ''),
        location: text(job.location, 150), remote: job.remote === true,
        contract_type: list(job.job_types).join(', ').slice(0, 100), compensation: '',
        description: plainText(job.description).slice(0, 8000), tags: list(job.tags).slice(0, 15),
        posted_at: isoDate(job.created_at)
      }));
    }
  },
  {
    id: 'remoteok', name: 'Remote OK', hosts: ['remoteok.com', 'www.remoteok.com'], cooldownMs: 30 * 60000,
    async list(fetchImpl) {
      const data = await getJson(fetchImpl, 'https://remoteok.com/api');
      if (!Array.isArray(data)) throw new SourceError('A fonte retornou dados inválidos.');
      // O primeiro item é o aviso legal da API, sem vaga.
      return data.filter(job => job && job.id && job.position).map(job => ({
        title: text(job.position, 200), company: text(job.company, 200), url: String(job.url || job.apply_url || ''),
        location: text(job.location, 150), remote: true, contract_type: 'Remoto',
        compensation: salaryRange(job.salary_min, job.salary_max, 'USD', 'year'),
        description: plainText(job.description).slice(0, 8000), tags: list(job.tags).slice(0, 15),
        posted_at: isoDate(job.date || job.epoch)
      }));
    }
  },
  {
    id: 'jobicy', name: 'Jobicy', hosts: ['jobicy.com', 'www.jobicy.com'], cooldownMs: 15 * 60000,
    async list(fetchImpl) {
      const data = await getJson(fetchImpl, 'https://jobicy.com/api/v2/remote-jobs?count=50');
      if (!Array.isArray(data?.jobs)) throw new SourceError('A fonte retornou dados inválidos.');
      return data.jobs.map(job => ({
        title: text(job.jobTitle, 200), company: text(job.companyName, 200), url: String(job.url || ''),
        location: text(job.jobGeo, 150), remote: true,
        contract_type: [...list(job.jobType), text(job.jobLevel, 40)].filter(Boolean).join(', ').slice(0, 100),
        compensation: salaryRange(job.salaryMin, job.salaryMax, job.salaryCurrency, job.salaryPeriod),
        description: plainText(job.jobDescription || job.jobExcerpt).slice(0, 8000),
        tags: list(job.jobIndustry).slice(0, 15), posted_at: isoDate(job.pubDate)
      }));
    }
  }
];
