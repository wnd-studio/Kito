// Adaptadores das fontes públicas de vagas. Cada adaptador consulta uma API JSON ou feed RSS
// (sem chave), valida o formato e devolve vagas normalizadas. Falhas ficam isoladas por fonte.
// apiEvidence: a listagem oficial da própria fonte serve de evidência quando a página do
// anúncio não pode ser lida automaticamente (bloqueio antirrobô, redirecionamento, JavaScript).
import { searchQueries } from '../job-terms.mjs';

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

async function request(fetchImpl, url, accept) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: accept, 'User-Agent': USER_AGENT },
      redirect: 'error', signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
  } catch {
    throw new SourceError('Fonte indisponível ou sem resposta.');
  }
  if (!response.ok) throw new SourceError(`Fonte de vagas indisponível (HTTP ${response.status}).`);
  return response;
}

async function getJson(fetchImpl, url) {
  const response = await request(fetchImpl, url, 'application/json');
  try { return await response.json(); }
  catch { throw new SourceError('A fonte retornou dados inválidos.'); }
}

async function getText(fetchImpl, url, accept) {
  const response = await request(fetchImpl, url, accept);
  try { return await response.text(); }
  catch { throw new SourceError('A fonte retornou dados inválidos.'); }
}

// Feeds RSS: lê cada <item> sem dependência externa. Conteúdo vem escapado
// (&lt;p&gt;) ou em CDATA; os dois casos viram texto puro.
const xmlDecode = value => String(value || '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
export function rssItems(xml) {
  return [...String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(([, body]) => {
    const field = name => {
      const match = body.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
      return match ? xmlDecode(match[1]).trim() : '';
    };
    return { title: field('title'), link: field('link') || field('guid'), region: field('region'), type: field('type'),
      category: field('category'), skills: field('skills'), description: field('description'), pubDate: field('pubDate') };
  });
}

// Sem parâmetros de rastreio no link salvo.
function cleanLink(value) {
  try {
    const url = new URL(String(value || ''));
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key)) url.searchParams.delete(key);
    return url.href;
  } catch { return ''; }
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
    // As páginas do Remote OK costumam bloquear leitura automática; a API basta como evidência.
    id: 'remoteok', name: 'Remote OK', hosts: ['remoteok.com', 'www.remoteok.com'], cooldownMs: 30 * 60000, apiEvidence: true,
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
  },
  {
    // Busca por palavra-chave: cada termo do usuário (e o equivalente em inglês) vira uma consulta.
    // Para quem está no Brasil, a própria Himalayas filtra as vagas que aceitam o país.
    // tagMatch: categorias da Himalayas são cargos ("Motion Designer"), não áreas amplas.
    id: 'himalayas', name: 'Himalayas', hosts: ['himalayas.app'], cooldownMs: 30 * 60000, apiEvidence: true, tagMatch: true,
    async list(fetchImpl, { terms = [], brazil = false } = {}) {
      const queries = searchQueries(terms);
      const country = brazil ? '&country=BR' : '';
      const urls = queries.length
        ? queries.map(term => `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(term)}&limit=20${country}`)
        : ['https://himalayas.app/jobs/api?limit=20'];
      const seen = new Set();
      const jobs = [];
      let failure = null;
      let answered = 0;
      for (const url of urls) {
        let data;
        try { data = await getJson(fetchImpl, url); }
        catch (error) { failure = error; continue; }
        if (!Array.isArray(data?.jobs)) { failure = new SourceError('A fonte retornou dados inválidos.'); continue; }
        answered++;
        for (const job of data.jobs) {
          const link = cleanLink(job.guid || job.applicationLink);
          if (!link || seen.has(link)) continue;
          seen.add(link);
          // A lista pode ter dezenas de países: o Brasil vai na frente para não ser cortado.
          const places = list(job.locationRestrictions).sort((a, b) => Number(/^bra[sz]il$/i.test(b)) - Number(/^bra[sz]il$/i.test(a)));
          jobs.push({
            title: text(job.title, 200), company: text(job.companyName, 200), url: link,
            company_group: String(job.companySlug || ''),
            location: places.length ? places.join(', ').slice(0, 150) : 'Worldwide', remote: true,
            contract_type: [text(job.employmentType, 60), ...list(job.seniority)].filter(Boolean).join(', ').slice(0, 100),
            compensation: salaryRange(job.minSalary, job.maxSalary, job.currency || 'USD', job.salaryPeriod),
            description: plainText(job.description || job.excerpt).slice(0, 8000),
            tags: [...list(job.categories), ...list(job.parentCategories)].map(tag => tag.replace(/-/g, ' ')).slice(0, 15),
            posted_at: isoDate(job.pubDate)
          });
        }
      }
      if (!answered && failure) throw failure;
      return jobs;
    }
  },
  {
    id: 'weworkremotely', name: 'We Work Remotely', hosts: ['weworkremotely.com', 'www.weworkremotely.com'],
    cooldownMs: 30 * 60000, apiEvidence: true,
    async list(fetchImpl) {
      const accept = 'application/rss+xml, application/xml';
      const xml = await getText(fetchImpl, 'https://weworkremotely.com/remote-jobs.rss', accept);
      if (!/<rss\b/i.test(xml)) throw new SourceError('A fonte retornou dados inválidos.');
      // O feed de design traz vagas que já saíram do feed geral; se falhar, vale o geral.
      let design = '';
      try { design = await getText(fetchImpl, 'https://weworkremotely.com/categories/remote-design-jobs.rss', accept); }
      catch { /* opcional */ }
      const seen = new Set();
      return [...rssItems(xml), ...rssItems(design)]
        .filter(item => !seen.has(item.link) && seen.add(item.link))
        .map(item => {
        // O título do feed vem como "Empresa: Cargo".
        const split = item.title.indexOf(': ');
        const company = split > 0 ? item.title.slice(0, split) : '';
        const title = split > 0 ? item.title.slice(split + 2) : item.title;
        return {
          title: text(title, 200), company: text(company, 200), url: cleanLink(item.link),
          location: text(item.region, 150), remote: true, contract_type: text(item.type, 100) || 'Remoto', compensation: '',
          description: plainText(item.description).slice(0, 8000),
          tags: [item.category, ...item.skills.split(',')].map(tag => text(tag, 60)).filter(Boolean).slice(0, 15),
          posted_at: isoDate(item.pubDate)
        };
      });
    }
  },
  {
    // Vagas remotas e híbridas do Brasil. A página do anúncio traz o título (conferência normal).
    id: 'remotar', name: 'Remotar', hosts: ['remotar.com.br'], cooldownMs: 30 * 60000,
    async list(fetchImpl, { terms = [] } = {}) {
      const queries = searchQueries(terms);
      const seen = new Set();
      const jobs = [];
      let failure = null;
      let answered = 0;
      for (const query of queries) {
        let data;
        try { data = await getJson(fetchImpl, `https://api.remotar.com.br/jobs?search=${encodeURIComponent(query)}`); }
        catch (error) { failure = error; continue; }
        if (!Array.isArray(data?.data)) { failure = new SourceError('A fonte retornou dados inválidos.'); continue; }
        answered++;
        for (const job of data.data) {
          const id = Number(job?.id);
          if (!Number.isInteger(id) || id <= 0 || seen.has(id) || job.expired === true || job.active === false) continue;
          seen.add(id);
          const remote = job.type === 'remote';
          const tags = (Array.isArray(job.jobTags) ? job.jobTags : []).map(entry => text(entry?.tag?.name, 60).replace(/^[^\p{L}\p{N}]+/u, '')).filter(Boolean);
          const place = [job.city, job.state].map(value => text(value?.name ?? value, 60)).filter(Boolean).join(', ');
          const salary = job.jobSalary || {};
          jobs.push({
            title: text(job.title, 200), company: text(job.company?.name || job.companyDisplayName, 200),
            url: `https://remotar.com.br/job/${id}`,
            // Quando a Remotar aponta o formulário da própria empresa, a inscrição abre direto nele.
            apply_url: job.isExternalLink && /^https:\/\//i.test(job.externalLink || '') ? cleanLink(job.externalLink) : '',
            location: remote ? 'Brasil' : place, remote,
            contract_type: tags.filter(tag => /\b(pj|clt|freela\w*|contrato|tempor\w*|est[aá]gio)\b/i.test(tag)).join(', ').slice(0, 100) || (remote ? 'Remoto' : 'Híbrido'),
            compensation: salaryRange(salary.from, salary.to, salary.currency || 'BRL'),
            description: plainText(job.description || job.subtitle).slice(0, 8000),
            tags: tags.slice(0, 15), posted_at: isoDate(job.createdAt)
          });
        }
      }
      if (!answered && failure) throw failure;
      return jobs;
    }
  },
  {
    id: 'workingnomads', name: 'Working Nomads', hosts: ['www.workingnomads.com', 'workingnomads.com'],
    cooldownMs: 30 * 60000, apiEvidence: true,
    async list(fetchImpl) {
      const data = await getJson(fetchImpl, 'https://www.workingnomads.com/api/exposed_jobs/');
      if (!Array.isArray(data)) throw new SourceError('A fonte retornou dados inválidos.');
      return data.map(job => ({
        title: text(job.title, 200), company: text(job.company_name, 200), url: cleanLink(job.url),
        location: text(job.location, 150), remote: true, contract_type: 'Remoto', compensation: '',
        description: plainText(job.description).slice(0, 8000),
        tags: [job.category_name, ...String(job.tags || '').split(',')].map(tag => text(tag, 60)).filter(Boolean).slice(0, 15),
        posted_at: isoDate(job.pub_date)
      }));
    }
  }
];
