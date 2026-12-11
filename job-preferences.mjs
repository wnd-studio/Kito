// Preferências da triagem local. Uma instalação nova começa sem filtros pessoais.
export const JOB_SOURCE_IDS = Object.freeze(['remotive', 'arbeitnow', 'remoteok', 'jobicy', 'himalayas', 'weworkremotely', 'workingnomads', 'remotar']);
// Fontes que existiam antes de known_sources. Preferências antigas só conheciam estas.
const LEGACY_SOURCE_IDS = Object.freeze(['remotive', 'arbeitnow', 'remoteok', 'jobicy']);
export const DEFAULT_REMOTE_ELIGIBILITY = 'worldwide, anywhere, global, brazil, brasil, latam, latin america, south america, americas';

export const DEFAULT_JOB_PREFERENCES = Object.freeze({
  keywords: '',
  excluded_terms: '',
  localities: '',
  remote_only: false,
  exclude_senior: false,
  exclude_unpaid: true,
  min_score: 60
});

// Campos opcionais. Ficam fora do objeto salvo enquanto o usuário não os define,
// para que preferências gravadas em versões anteriores continuem válidas.
export const OPTIONAL_JOB_PREFERENCES = Object.freeze({
  portfolio_url: '',
  profile_summary: '',
  profile_summary_en: '',
  remote_eligibility: DEFAULT_REMOTE_ELIGIBILITY,
  sources: JOB_SOURCE_IDS
});

// Compatibilidade com o filtro que era aplicado antes de existir configuração.
export const LEGACY_JOB_PREFERENCES = Object.freeze({
  keywords: 'motion, animação, editor de vídeo, edição, video edit, design, audiovisual, reels, shorts, after effects, premiere, blender, illustrator, photoshop, criativo',
  excluded_terms: 'dayz',
  localities: 'Belém, Ananindeua, Pará',
  remote_only: false,
  exclude_senior: true,
  exclude_unpaid: true,
  min_score: 60
});

export const searchTerms = value => String(value || '').split(/[,\n]/).map(term => term.trim()).filter(Boolean);

function validPortfolio(value) {
  if (value === '') return '';
  let url;
  try { url = new URL(value); } catch { throw Error('Link do portfólio inválido.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw Error('O portfólio deve usar HTTP ou HTTPS.');
  if (url.username || url.password || ['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname.toLowerCase())) {
    throw Error('Informe um link público para o portfólio.');
  }
  return url.toString();
}

export function validateJobPreferences(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Preferências de vagas inválidas.');
  const result = {};
  for (const key of ['keywords', 'excluded_terms', 'localities']) {
    if (typeof input[key] !== 'string' || input[key].length > 750) throw Error(`Campo ${key} inválido.`);
    const terms = searchTerms(input[key]);
    if (terms.length > 25 || terms.some(term => term.length > 80)) throw Error(`Limite de termos excedido em ${key}.`);
    result[key] = terms.join(', ');
  }
  for (const key of ['remote_only', 'exclude_senior', 'exclude_unpaid']) {
    if (typeof input[key] !== 'boolean') throw Error(`Campo ${key} deve ser verdadeiro ou falso.`);
    result[key] = input[key];
  }
  if (!Number.isInteger(input.min_score) || input.min_score < 0 || input.min_score > 100) {
    throw Error('A nota mínima deve estar entre 0 e 100.');
  }
  result.min_score = input.min_score;

  if (input.portfolio_url !== undefined) {
    if (typeof input.portfolio_url !== 'string' || input.portfolio_url.length > 300) throw Error('Link do portfólio inválido.');
    result.portfolio_url = validPortfolio(input.portfolio_url.trim());
  }
  if (input.profile_summary !== undefined) {
    if (typeof input.profile_summary !== 'string' || input.profile_summary.length > 1200) {
      throw Error('O resumo do perfil deve ter até 1.200 caracteres.');
    }
    result.profile_summary = input.profile_summary.trim();
  }
  if (input.profile_summary_en !== undefined) {
    if (typeof input.profile_summary_en !== 'string' || input.profile_summary_en.length > 1200) {
      throw Error('O resumo em inglês deve ter até 1.200 caracteres.');
    }
    result.profile_summary_en = input.profile_summary_en.trim();
  }
  if (input.remote_eligibility !== undefined) {
    if (typeof input.remote_eligibility !== 'string' || input.remote_eligibility.length > 750) {
      throw Error('Campo remote_eligibility inválido.');
    }
    const terms = searchTerms(input.remote_eligibility);
    if (terms.length > 25 || terms.some(term => term.length > 80)) throw Error('Limite de termos excedido em remote_eligibility.');
    result.remote_eligibility = terms.join(', ');
  }
  if (input.sources !== undefined) {
    if (!Array.isArray(input.sources) || input.sources.length > JOB_SOURCE_IDS.length ||
        input.sources.some(id => !JOB_SOURCE_IDS.includes(id))) throw Error('Fontes de vagas inválidas.');
    result.sources = JOB_SOURCE_IDS.filter(id => input.sources.includes(id));
  }
  if (input.known_sources !== undefined) {
    if (!Array.isArray(input.known_sources) || input.known_sources.length > JOB_SOURCE_IDS.length * 2) {
      throw Error('Fontes de vagas inválidas.');
    }
    // Ids de fontes removidas em versões futuras são ignorados, não recusados.
    result.known_sources = JOB_SOURCE_IDS.filter(id => input.known_sources.includes(id));
  }
  return result;
}

// Fonte nova entra ligada para quem já tinha escolhido fontes antes dela existir.
// Fontes que o usuário desligou continuam desligadas. Devolve null se nada mudou.
export function upgradeSources(preferences) {
  if (!preferences || !Array.isArray(preferences.sources)) return null;
  const known = Array.isArray(preferences.known_sources) ? preferences.known_sources : LEGACY_SOURCE_IDS;
  const added = JOB_SOURCE_IDS.filter(id => !known.includes(id));
  if (!added.length && Array.isArray(preferences.known_sources)) return null;
  return {
    ...preferences,
    sources: JOB_SOURCE_IDS.filter(id => preferences.sources.includes(id) || added.includes(id)),
    known_sources: [...JOB_SOURCE_IDS]
  };
}

// Preferências completas para quem consome: preenche os campos opcionais ausentes.
export function resolveJobPreferences(preferences = DEFAULT_JOB_PREFERENCES) {
  return { ...DEFAULT_JOB_PREFERENCES, ...OPTIONAL_JOB_PREFERENCES, ...preferences };
}
