import { existsSync } from 'node:fs';

// Apresentação padrão no idioma do anúncio. language: 'auto' (detecta), 'pt' ou 'en'.
// O resumo do perfil em português não entra num texto em inglês: usa o resumo em
// inglês das preferências ou deixa um lembrete entre colchetes para o usuário escrever.
export function coverLetter(item, { portfolio = '', profileSummary = '', profileSummaryEn = '', name = '', language = 'auto' } = {}) {
  const company = String(item.company || '').trim();
  const title = String(item.title || '').trim();
  const english = language === 'en' || (language === 'auto' && looksEnglish(`${title} ${item.description || ''} ${item.requirements || ''}`));
  const portfolioLink = String(portfolio || '').trim();
  const signature = String(name || '').trim();
  if (english) {
    const summary = String(profileSummaryEn || '').trim() || '[Write a sentence or two about your relevant experience, in English.]';
    return {
      language: 'en',
      subject: `Application — ${title}`,
      cover_letter: `Hello, ${company} team,\n\nI'm interested in the ${title} position. ${summary}\n\n${portfolioLink ? `You can see my work at ${portfolioLink}.\n\n` : ''}I'd be glad to talk about how I can help.\n\nThank you for your consideration.${signature ? `\n\nBest regards,\n${signature}` : ''}`
    };
  }
  const summary = String(profileSummary || '').trim() || '[Descreva aqui sua experiência relacionada à vaga.]';
  return {
    language: 'pt',
    subject: `Candidatura — ${title}`,
    cover_letter: `Olá, equipe da ${company}.\n\nTenho interesse na oportunidade de ${title.replace(/\.+$/, '')}. ${summary}\n\n${portfolioLink ? `Meu portfólio está em ${portfolioLink}.\n\n` : ''}Fico à disposição para conversar.\n\nObrigado pela atenção.${signature ? `\n\n${signature}` : ''}`
  };
}

export function prepareApplication(item, { resumePath = '', portfolio = '', profileSummary = '', profileSummaryEn = '', name = '' } = {}) {
  const prepared = { ...item };
  const company = String(prepared.company || '').trim();
  const title = String(prepared.title || '').trim();
  if (!company || !title) return prepared;

  const letter = coverLetter(prepared, { portfolio, profileSummary, profileSummaryEn, name });
  if (!String(prepared.cover_letter || '').trim()) prepared.cover_letter = letter.cover_letter;
  if (prepared.channel === 'email' && !String(prepared.subject || '').trim()) prepared.subject = letter.subject;
  if (!String(prepared.resume_path || '').trim() && resumePath && existsSync(resumePath)) {
    prepared.resume_path = resumePath;
  }
  return prepared;
}

// Anúncio em inglês recebe cobrança em inglês. Conta palavras comuns de cada idioma.
export function looksEnglish(text) {
  const words = String(text || '').toLowerCase().match(/[a-zà-ú]+/g) || [];
  const en = new Set(['the', 'and', 'you', 'with', 'for', 'our', 'will', 'are', 'your', 'experience', 'team', 'work']);
  const pt = new Set(['de', 'para', 'com', 'você', 'uma', 'experiência', 'equipe', 'trabalho', 'vaga', 'nossa', 'são', 'não']);
  let score = 0;
  for (const word of words.slice(0, 600)) score += en.has(word) ? 1 : pt.has(word) ? -1 : 0;
  return score > 3;
}

// Rascunho de cobrança educada. O usuário revisa e envia; nada é enviado sozinho.
export function followUpDraft(item, { name = '', at = new Date() } = {}) {
  const english = looksEnglish(`${item.title} ${item.description || item.requirements || ''}`);
  const sent = item.submitted_at ? new Date(item.submitted_at) : null;
  const signature = String(name || '').trim();
  if (english) {
    const when = sent ? ` on ${new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(sent)}` : '';
    return {
      language: 'en',
      subject: `Following up — ${item.title}`,
      body: `Hi, ${item.company} team,\n\nI applied for the ${item.title} position${when} and wanted to check whether there are any updates on the hiring process.\n\nI'm still very interested in the role and happy to share more about my work or answer any questions.\n\nThank you for your time.${signature ? `\n\nBest regards,\n${signature}` : ''}`
    };
  }
  const when = sent ? ` no dia ${new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' }).format(sent)}` : '';
  return {
    language: 'pt',
    subject: `Acompanhamento da candidatura — ${item.title}`,
    body: `Olá, equipe da ${item.company}. Tudo bem?\n\nEnviei minha candidatura para a vaga de ${item.title}${when} e gostaria de saber se há alguma atualização sobre o processo seletivo.\n\nSigo com muito interesse na oportunidade e à disposição para conversar ou enviar mais informações.\n\nAgradeço a atenção.${signature ? `\n\nAtenciosamente,\n${signature}` : ''}`
  };
}
