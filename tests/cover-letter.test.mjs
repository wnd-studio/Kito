import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverLetter, prepareApplication } from '../application-prep.mjs';
import { validateJobPreferences, DEFAULT_JOB_PREFERENCES } from '../job-preferences.mjs';

const englishJob = { company: 'Northern Lights', title: 'Motion Designer', channel: 'email',
  description: 'You will work with our creative team and your experience with After Effects will help the brand.' };
const portugueseJob = { company: 'Pixel', title: 'Editor de vídeo', channel: 'email',
  description: 'Vaga para editor com experiência em vídeos para a nossa equipe de conteúdo.' };

test('anúncio em inglês recebe apresentação e assunto em inglês, com o resumo em inglês', () => {
  const prepared = prepareApplication(englishJob, { profileSummary: 'Sou motion designer.', profileSummaryEn: "I'm a motion designer.", portfolio: 'https://ana.example', name: 'Ana' });
  assert.match(prepared.cover_letter, /^Hello, Northern Lights team,/);
  assert.match(prepared.cover_letter, /I'm a motion designer\./);
  assert.doesNotMatch(prepared.cover_letter, /Sou motion designer/, 'resumo em português não entra no texto em inglês');
  assert.match(prepared.cover_letter, /You can see my work at https:\/\/ana\.example/);
  assert.match(prepared.cover_letter, /Best regards,\nAna$/);
  assert.equal(prepared.subject, 'Application — Motion Designer');
});

test('sem resumo em inglês, o texto traz um lembrete para completar', () => {
  const letter = coverLetter(englishJob, { profileSummary: 'Sou motion designer.' });
  assert.equal(letter.language, 'en');
  assert.match(letter.cover_letter, /\[Write a sentence or two about your relevant experience, in English\.\]/);
});

test('anúncio em português continua em português e o idioma pode ser forçado', () => {
  const prepared = prepareApplication(portugueseJob, { profileSummary: 'Sou editor.', name: 'Ana' });
  assert.match(prepared.cover_letter, /^Olá, equipe da Pixel\./);
  assert.match(prepared.cover_letter, /Sou editor\./);
  assert.match(prepared.cover_letter, /\n\nAna$/);
  assert.equal(prepared.subject, 'Candidatura — Editor de vídeo');
  assert.equal(coverLetter(portugueseJob, { language: 'en' }).language, 'en');
  assert.equal(coverLetter(englishJob, { language: 'pt' }).language, 'pt');
  const kept = prepareApplication({ ...englishJob, cover_letter: 'Texto meu.' });
  assert.equal(kept.cover_letter, 'Texto meu.', 'apresentação já escrita não é trocada');
});

test('resumo em inglês é validado nas preferências', () => {
  assert.equal(validateJobPreferences({ ...DEFAULT_JOB_PREFERENCES, profile_summary_en: '  Hi.  ' }).profile_summary_en, 'Hi.');
  assert.throws(() => validateJobPreferences({ ...DEFAULT_JOB_PREFERENCES, profile_summary_en: 'x'.repeat(1201) }), /inglês/);
});
