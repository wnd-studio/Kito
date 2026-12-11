// Triagem configurável dos resultados pesquisados.
// A pontuação textual não substitui a conferência da vaga e dos requisitos.
import { DEFAULT_JOB_PREFERENCES, DEFAULT_REMOTE_ELIGIBILITY, searchTerms } from './job-preferences.mjs';
import { expandKeywords, fold } from './job-terms.mjs';

export { fold };
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// O termo precisa começar uma palavra ("motion" não casa com "promotion").
// Palavras curtas ("ux", "ui") só contam como palavra inteira.
export function containsTerm(text, term) {
  if (!term) return false;
  const end = term.length <= 3 ? '(?:$|[^a-z0-9])' : '';
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}${end}`).test(text);
}

// Anúncios que citam a área mas não são trabalho na profissão.
const JUNK_TITLE = /\b(ai (?:trainer|training|tutor|evaluator)|(?:animation|video|design|motion) expert|data annotat\w*|annotator|banco de talentos|talent (?:pool|community)|motion (?:planning|control)|virtual assistant|assistente virtual|macbook expert|gravador\S* de videos?)(?![a-z0-9])/;
const JUNK_TEXT = /\b(commission[- ]only|somente (?:por )?comissao|apenas (?:por )?comissao|unpaid (?:trial|test)|teste nao remunerado|train(?:ing)? (?:frontier |next[- ]generation )?ai (?:models?|systems?)|ai training data|treinar modelos de ia)\b/;
export const isJunk = (title, text = '') => JUNK_TITLE.test(fold(title)) || JUNK_TEXT.test(fold(text));

// Freelance, contrato ou PJ, lido do tipo de contratação, do cargo e das etiquetas.
const FLEXIBLE = /\b(freela(?:ncer?)?|contract(?:or)?|contrato|pj|temporar\w*|part[- ]time|meio periodo|hourly|por projeto|project[- ]based)\b/;
// Ferramentas da área: quanto mais o anúncio pede, mais ele combina.
const TOOLS = ['after effects', 'premiere', 'blender', 'cinema 4d', 'davinci', 'photoshop', 'illustrator', 'motion graphics', '3d', 'storyboard'];

const SENIOR = /\b(senior|sr|lead|head|principal|staff|diretor|director|gerente|coordenador|manager)\b/;
const JUNIOR = /estagi(?:o|ari[oa])|intern|junior|jr\b|assistente|trainee|entry.level/;
// Níveis listados pela fonte (ex.: "Full Time, Mid-level, Senior").
const HIGH_LEVEL = /\b(senior|lead|manager|director|executive)\b/;
const OPEN_LEVEL = /\b(entry|junior|mid|pleno|intern|estagio)/;
const RESTRICTED_REGION = /(?:\b(?:us|usa|united states|canada|uk|united kingdom|europe|emea)\b.{0,30}\b(?:only|exclusiv[oa]?|somente)\b|\b(?:only|exclusiv[oa]?|somente)\b.{0,30}\b(?:us|usa|united states|canada|uk|united kingdom|europe|emea)\b|must (?:be based|reside|live) in (?:the )?(?:us|usa|united states|canada|uk|united kingdom|europe|emea))/;
const MAX_POSTING_AGE = 60 * 86400000;

const reject = (reason, extra = {}) => ({ accepted: false, reason, highlights: [], matched_keywords: [], ...extra });

export function assessJob(item, at = new Date(), preferences = DEFAULT_JOB_PREFERENCES) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return reject('Registro inválido.');
  const title = fold(item.title);
  const requirements = fold(item.requirements);
  const description = fold(item.description);
  const location = fold(item.location);
  const contract = fold(item.contract_type);
  const tags = fold(Array.isArray(item.tags) ? item.tags.join(' ') : item.tags);
  const text = `${title} ${requirements} ${description} ${tags}`;
  const verification = item.verification;
  const checked = new Date(verification?.checked_at);

  if (!item.source || !item.source_url || !item.application_url || !item.match_reason || !item.requirements || !item.cover_letter) {
    return reject('Faltam origem, links, requisitos, motivo de aderência ou apresentação.');
  }
  if (verification?.status !== 'verified' || String(verification.notes ?? '').trim().length < 20 || Number.isNaN(checked.getTime())) {
    return reject('Anúncio sem evidência suficiente de verificação.');
  }
  const verificationAge = at.getTime() - checked.getTime();
  if (verificationAge < -10 * 60000 || verificationAge > 7 * 86400000) {
    return reject('Verificação antiga ou com data futura. Confira a vaga novamente.');
  }
  if (item.deadline && /^\d{4}-\d{2}-\d{2}$/.test(item.deadline) && item.deadline < at.toISOString().slice(0, 10)) {
    return reject('O prazo de candidatura terminou.');
  }
  const posted = item.posted_at ? Date.parse(item.posted_at) : NaN;
  const postingAge = Number.isNaN(posted) ? null : at.getTime() - posted;
  if (postingAge !== null && postingAge > MAX_POSTING_AGE) return reject('Anúncio publicado há mais de 60 dias.');

  // Palavras-chave do usuário mais cargos equivalentes (ver job-terms.mjs).
  const expanded = expandKeywords(searchTerms(preferences.keywords));
  const keywords = expanded.map(entry => entry.term);
  const excluded = searchTerms(preferences.excluded_terms).map(fold);
  const localities = searchTerms(preferences.localities).map(fold);
  const excludedHit = excluded.find(term => containsTerm(text, term));
  if (excludedHit) return reject(`Termo excluído nas suas preferências (${excludedHit}).`);
  if (keywords.length && isJunk(title, text)) return reject('Anúncio genérico ou fora do trabalho na área');
  if (preferences.exclude_senior && (SENIOR.test(title) || (HIGH_LEVEL.test(contract) && !OPEN_LEVEL.test(contract)))) {
    return reject('Cargo de liderança ou senioridade incompatível.');
  }
  if (preferences.exclude_unpaid && /\b(unpaid|voluntari[oa]|nao remunerad[oa])\b/.test(`${contract} ${fold(item.compensation)}`)) {
    return reject('Oportunidade sem remuneração.');
  }
  const matchedInTitle = keywords.filter(term => containsTerm(title, term));
  const matchedInText = keywords.filter(term => containsTerm(text, term));
  if (keywords.length && !matchedInText.length) return reject('Cargo fora das áreas escolhidas nas preferências.');

  const mode = `${location} ${contract}`;
  const remote = item.remote === true || /remot|home office|anywhere|worldwide|online|trabalho a distancia/.test(mode);
  const local = localities.some(term => location.includes(term));
  if (preferences.remote_only && !remote) return reject('Vaga fora do modo remoto escolhido.');
  const eligibility = `${location} ${requirements}`;
  const restrictedRegion = RESTRICTED_REGION.test(eligibility);
  const regionBoundRemote = remote && /\b(?:us|usa|united states|canada|uk|united kingdom|europe|emea)\b/.test(location)
    && !/\b(?:brazil|brasil|latam|latin america|worldwide|anywhere|global)\b/.test(location);
  if (localities.length && (restrictedRegion || regionBoundRemote)) {
    return reject('Restrição territorial incompatível com candidatura do Brasil.');
  }
  const unspecifiedLocation = /^(?:|brasil|brazil|a definir|a combinar|nao informado|nao divulgad[oa]|nacional|latam)$/.test(location);
  if (localities.length && !remote && !local && (!unspecifiedLocation || /presencial|hibrid|on.site|on site/.test(mode))) {
    return reject('Vaga presencial ou híbrida fora das regiões escolhidas.');
  }

  // Cargo no título vale muito mais que uma menção solta na descrição.
  // A primeira área das preferências é a principal e vem na frente das demais.
  const main = expanded.length && matchedInTitle.some(term => expanded.find(entry => entry.term === term)?.label === expanded[0].label);
  const role = keywords.length ? (main ? 30 : matchedInTitle.length ? 22 : 12) : 22;
  const tools = TOOLS.filter(tool => containsTerm(text, tool)).length;
  const skills = role + Math.min(3, tools) * 5;
  const flexible = FLEXIBLE.test(`${title} ${contract} ${tags}`);
  const contractPoints = flexible ? 10 : 4;
  const junior = JUNIOR.test(`${title} ${contract}`);
  const seniority = junior ? 10 : 8;
  const geography = remote || local ? 12 : 8;
  const paid = /(?:r\$|us\$|usd|eur|euro|brl|salario|bolsa|€|£)\s*[\d.,]+/i.test(fold(item.compensation));
  const pay = paid ? 8 : 4;
  const freshness = postingAge !== null ? postingAge : verificationAge;
  const recency = freshness <= 3 * 86400000 ? 15 : freshness <= 14 * 86400000 ? 12 : 8;
  const calculatedScore = skills + contractPoints + seniority + geography + pay + recency;
  const statedScore = item.match_score === undefined || item.match_score === null ? null : Number(item.match_score);
  if (statedScore !== null && (!Number.isInteger(statedScore) || statedScore < 0 || statedScore > 100)) {
    return reject('Pontuação declarada inválida.');
  }
  // A avaliação editorial pode reduzir a nota, mas não elevar uma aderência
  // que os requisitos efetivamente identificados não sustentam.
  const score = statedScore === null ? calculatedScore : Math.min(statedScore, calculatedScore);

  // Destaques mostram o termo que o usuário digitou, sem repetir sinônimos do mesmo grupo.
  const labels = terms => [...new Set(terms.map(term => expanded.find(entry => entry.term === term)?.label || term))];
  const titleLabels = labels(matchedInTitle);
  const textLabels = labels(matchedInText);
  const highlights = [];
  if (titleLabels.length) highlights.push(`Cargo cita ${titleLabels.slice(0, 3).join(', ')}`);
  const extraMatches = textLabels.filter(label => !titleLabels.includes(label));
  if (extraMatches.length) highlights.push(`Descrição menciona ${extraMatches.slice(0, 4).join(', ')}`);
  if (flexible) highlights.push('Freelance ou contrato');
  if (remote) highlights.push('Trabalho remoto');
  else if (local) highlights.push('Na região escolhida');
  if (junior) highlights.push('Nível de entrada ou estágio');
  if (paid) highlights.push('Remuneração informada');
  if (postingAge !== null && postingAge <= 3 * 86400000) highlights.push('Publicada nos últimos 3 dias');
  const breakdown = { role: skills, contract: contractPoints, seniority, geography, pay, recency };
  if (score < preferences.min_score) {
    return reject(`Aderência abaixo de ${preferences.min_score}/100.`, { score, highlights, breakdown, matched_keywords: textLabels });
  }
  return { accepted: true, score, reason: '', highlights, breakdown, matched_keywords: textLabels };
}

// Elegibilidade de vagas remotas para quem está no Brasil (usada na busca).
export function remoteEligible(location, terms = DEFAULT_REMOTE_ELIGIBILITY) {
  const place = fold(location).trim();
  const accepted = searchTerms(terms).map(fold);
  if (!place || !accepted.length) return true;
  return accepted.some(term => containsTerm(place, term));
}
