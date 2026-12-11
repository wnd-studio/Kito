// Expansão de palavras-chave da triagem. Quem escreve "motion" também quer ver
// "Animador 2D"; quem escreve "editor de vídeo" também quer "Videomaker".
// Cada grupo reúne cargos equivalentes em PT e EN. Termos curtos (até 3 letras)
// só casam como palavra inteira (ver containsTerm em job-match.mjs).

// Minúsculas e sem acentos. Reexportada por job-match.mjs.
export const fold = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const GROUPS = [
  ['motion', 'motion design', 'motion designer', 'motion graphics', 'animador', 'animadora', 'animator', 'animacao', 'animation', 'after effects'],
  ['editor de video', 'edicao de video', 'video editor', 'video editing', 'videomaker', 'video maker', 'filmmaker', 'editor audiovisual', 'pos-producao', 'pos producao', 'post-production', 'post production', 'video producer', 'produtor de video', 'premiere pro', 'editor de criativos', 'editor de vsl', 'editor de reels', 'editor de motion'],
  ['audiovisual', 'videomaker', 'filmmaker', 'producao audiovisual', 'video producer'],
  ['designer grafico', 'design grafico', 'graphic designer', 'graphic design', 'visual designer', 'diretor de arte', 'art director'],
  ['ux', 'ui', 'ux designer', 'ui designer', 'product designer', 'designer de produto', 'ux/ui', 'ui/ux'],
  ['reels', 'shorts', 'tiktok', 'short-form', 'short form', 'social video'],
  ['blender', '3d artist', '3d designer', 'artista 3d', 'modelador 3d', '3d generalist', '3d animator'],
  ['illustrator', 'ilustrador', 'ilustradora', 'illustration', 'ilustracao'],
  ['photoshop', 'retoucher', 'retocador', 'tratamento de imagem'],
  // "creative" sozinho pega "Creative Engineer" e afins; só cargos criativos explícitos.
  ['criativo', 'creative designer', 'designer criativo', 'creative producer', 'creative director', 'diretor criativo'],
  ['desenvolvedor', 'developer', 'programador', 'software engineer', 'engenheiro de software'],
  ['frontend', 'front-end', 'front end'],
  ['backend', 'back-end', 'back end'],
  ['marketing', 'marketing digital', 'digital marketing', 'performance marketing'],
  ['social media', 'redes sociais', 'community manager', 'gestor de midias sociais'],
  ['redator', 'redatora', 'copywriter', 'content writer', 'redacao publicitaria'],
  ['dados', 'data analyst', 'analista de dados', 'data scientist', 'cientista de dados']
];
const FOLDED = GROUPS.map(group => group.map(fold));
// Termo amplo abre para os específicos, nunca o contrário: quem escolhe "designer
// gráfico" não quer todo "Product Designer" ou "Design Engineer".
const BROAD = { design: 'designer grafico', designer: 'designer grafico' };
// Como cada área costuma ser anunciada em inglês (ou no cargo completo), para as fontes com busca.
const SEARCH_ALIASES = {
  motion: 'motion designer', 'motion design': 'motion designer', 'editor de video': 'video editor',
  'edicao de video': 'video editor', 'designer grafico': 'graphic designer', ilustrador: 'illustrator',
  animador: 'animator', redator: 'copywriter'
};

// Consultas enviadas às fontes com busca: os termos do usuário e seus equivalentes.
export function searchQueries(terms, limit = 8) {
  const result = [];
  const seen = new Set();
  const push = term => {
    if (term && !seen.has(fold(term)) && result.length < limit) { seen.add(fold(term)); result.push(term); }
  };
  terms.slice(0, 6).forEach(push);
  terms.forEach(term => push(SEARCH_ALIASES[fold(term)]));
  return result;
}
const MAX_TERMS = 80;

// Devolve [{ term, label }]: term já normalizado para busca; label é o termo que o
// usuário digitou, usado nos destaques ("Cargo cita motion").
export function expandKeywords(terms) {
  const result = [];
  const seen = new Set();
  const push = (term, label) => {
    if (!term || seen.has(term) || result.length >= MAX_TERMS) return;
    seen.add(term);
    result.push({ term, label });
  };
  for (const label of terms) push(fold(label), label);
  for (const label of terms) {
    const term = fold(label);
    const key = BROAD[term] || term;
    for (const group of FOLDED) if (group.includes(key)) group.forEach(member => push(member, label));
  }
  return result;
}
