# Kito — guia para desenvolvimento

Kito é uma central pessoal (PT-BR) para Windows: tarefas, rotina, finanças (Pluggy), vagas com candidatura aprovada manualmente, Gmail, espaços, atalhos e "Meu PC". Há também um app móvel separado (Capacitor) com dados próprios.

## Arquitetura

```
desktop/main.mjs      Electron: janela, bandeja, IPC seguro, credenciais (safeStorage), notificações, banco por ambiente
desktop/preload.cjs   Expõe window.wndWindow e window.wndBank (contextBridge)
desktop/update-check  Consulta a última release no GitHub (aviso de atualização)
sync.mjs              Conta do Kito (e-mail + senha, scrypt) e sincronização com o app móvel: servidor HTTP na rede local (porta 4518, só abre se existir conta), snapshot do hub no formato do backup móvel v1, mesclagem sem apagar quando os dois lados mudam
server.mjs            HTTP em 127.0.0.1:4517 (VAGAS_PORT). Rotas GET/POST. POST exige Origin + x-csrf-token + JSON
core.mjs              SQLite (node:sqlite) de vagas: opportunities, events, runs, mail_links, job_alerts, dismissed
hub.mjs               SQLite compartilhado: tarefas, rotina, transações, bills, bank_*, espaços, atalhos, preferências
banking.mjs           Sincronização Pluggy → hub (saveBankSync), atualização de conexão
pluggy.mjs            Cliente da API Pluggy (só no processo Node/Electron)
bank-insights.mjs     Categorias, transferências internas, recorrências, resultado mensal
gmail.mjs             OAuth (PKCE + loopback), envio MIME, respostas, avisos ao próprio usuário, conciliação
job-search.mjs        Busca em várias fontes (botão "Buscar vagas" ou automática diária). Uma busca por vez (isSearchRunning)
job-sources/index.mjs Adaptadores: Remotive, Arbeitnow, Remote OK, Jobicy, Himalayas (por palavra-chave), We Work Remotely (RSS), Working Nomads
job-terms.mjs         Sinônimos de cargos PT/EN (expandKeywords) usados na pré-triagem e no assessJob
automation.mjs        Busca diária de vagas (padrão 07:00) e lembretes da rotina; o Electron chama automationTick a cada 30 s
job-match.mjs         Triagem/pontuação de vagas (assessJob) conforme preferências
job-preferences.mjs   Preferências de vagas (defaults e validação)
application-prep.mjs  Gera apresentação padrão e assunto
daily-import.mjs      Importa JSON/NDJSON de busca externa (automação Codex)
cli.mjs               Comandos de linha para a fila de vagas (list, claim, submitted, ...)
public/               Interface web: index.html + app.js (monolítico, ~2100 linhas) + onboarding.js (entrevista inicial) + mascot.js (Kito 3D da Saúde) + CSS (kito.css é a camada carregada)
mobile/               App Capacitor (Vite). src/main.js (UI) e src/model.js (modelo + backup v1). Dados no aparelho, sem ligação com o SQLite do desktop
tests/                node:test (npm test). browser-smoke.cjs e desktop-window-smoke.cjs exigem Edge/Playwright
docs/GUIA.md          Guia de uso e desenvolvimento
DESIGN.md             Sistema visual
```

Fluxo de dados: `app.js` → `fetch` (JSON, CSRF) → `server.mjs` → módulo de domínio → SQLite. Cada refresh chama `load()` e refaz `render()` da view inteira.

## Como rodar

```powershell
npm ci
npm run desktop      # Electron em desenvolvimento
npm start            # só servidor; abra o link de acesso de uso único impresso no console (http://127.0.0.1:4517/?token=…)
npm test             # testes Node (servidor, Gmail, Pluggy, vagas, finanças, hub)
cd mobile; npm ci; npm test; npm run build
```

**Atenção ao banco de desenvolvimento:** em modo dev (`!app.isPackaged`) o Electron usa `./data/vagas.sqlite` dentro da pasta do projeto. Esta pasta (`Kito-GitHub`) não tem `data/`; os dados reais estão em `C:\Users\wnd2\Desktop\Vagas\data\vagas.sqlite`. Para trabalhar com os dados reais sem copiá-los para o repositório, defina antes de rodar:

```powershell
$env:VAGAS_DB_PATH = "C:\Users\wnd2\Desktop\Vagas\data\vagas.sqlite"
npm run desktop
```

Nunca commite `data/`, `outbox/`, `imports/`, `backups/`, `.env`, credenciais ou `*.sqlite` (já estão no `.gitignore`).

Histórico das pastas: `Desktop\Vagas` foi onde o projeto começou e ainda tem dados reais e ignorados pelo git. `Kito-GitHub` é o repositório publicado; em 28/11/2026 foi avançado por fast-forward até o commit `44ed1eb` da pasta Vagas (que contém o app móvel e o job-search).

## Convenções

- Textos da interface e comentários em português do Brasil. Variáveis de ambiente antigas usam prefixo `VAGAS_` (mantenha-as).
- Rotas em `server.mjs` por regex; toda nova rota de escrita fica dentro do bloco `if(req.method==='POST')` (CSRF).
- Validação fica no módulo de domínio (`str`, `requireText`, `idNum`, `validDate`, `canonicalUrl`), nunca confie no cliente.
- Migrações de schema: `CREATE TABLE IF NOT EXISTS` + `PRAGMA table_info` + `ALTER TABLE ADD COLUMN` (ver topo de `core.mjs` e `hub.mjs`).
- Na interface: ações de clique em `data-action` (listener de `click` em `app.js`); formulários em `data-form` (listener de `submit`); diálogos de criação em `addDialog(kind)`; `toast()` para feedback.
- Credenciais: Pluggy e Gmail ficam criptografadas com `safeStorage` na pasta do usuário. Nunca vão para o renderer nem para logs.

## Invariantes de segurança (não quebrar)

- **Candidatura só é enviada após aprovação individual** (`decide` → `approved`). Nenhuma automação aprova.
- Apresentação com o lembrete entre colchetes (`coverLetter` sem resumo) não pode ser aprovada: `decide` recusa e a tela seleciona o trecho (`LETTER_GAP`).
- Cobrança de retorno também nunca é enviada sozinha: o aviso só sugere; o usuário revisa o texto e clica para enviar.
- Envio de candidatura: `claimSubmission` reserva o registro (`submitting`) com um Message-ID antes do `send`. Falha ambígua vira "incerta" e é conciliada por Message-ID (`reconcileSentEmails`), **nunca** reenviada automaticamente.
- `gmail.request` não repete `POST /messages/send` após 401.
- Avisos de nova vaga ao próprio e-mail também reservam Message-ID antes do envio (`claimJobAlert`).
- Vaga só entra com verificação (`verified_at`) e evidência; `assessJob` rejeita anúncios antigos ou sem evidência.
- Verificação: a página do anúncio precisa mostrar o título. Só fontes com `apiEvidence` aceitam a listagem oficial como evidência quando a página não pode ser lida, e mesmo nelas 404/410 nunca entra. A nota de verificação diz qual evidência foi usada.
- Vagas descartadas (`dismissed_opportunities`) não voltam por 90 dias ou pela mesma URL.
- Pluggy: `refreshBankItem` só importa após confirmação de atualização; `saveBankSync` não apaga transações já importadas em respostas parciais.

## Pontos de atenção (levantados em 28/11/2026)

- Entrevista inicial: `public/onboarding.js` (usa os globais de `app.js`) → `POST /api/onboarding` → `completeOnboarding` em `hub.mjs` (valida tudo, grava numa transação). Abre quando `getProfile().onboarded` é falso; bancos com dados contam como já entrevistados. O teste de UI percorre a entrevista num banco novo.
- Funil: candidatura enviada tem `stage` ('' aguardando, replied, interview, offer, closed). Resposta detectada no Gmail move para replied (`markMailReplyNotified`). Vaga de formulário vira enviada por `markApplied` (só de needs_action, após aprovação). Cobrança: sugerida 7 dias após envio/última cobrança, no máximo 2 (`followUpDueAt`); aviso diário às 9h em `automation.mjs`; envio pelo Gmail só por clique, como resposta na conversa vinculada (`POST /api/opportunities/:id/follow-up` com `how:'email'`).
- Idioma da apresentação: `coverLetter` (application-prep.mjs) detecta inglês no anúncio (`looksEnglish`) e usa `profile_summary_en`; sem ele, deixa um lembrete entre colchetes. `POST /api/opportunities/:id/letter` refaz no idioma pedido (só em revisão, via `edit`).
- Qualidade da busca: o termo precisa começar uma palavra (`containsTerm`); termo específico não abre para o genérico (`BROAD` em `job-terms.mjs`); a primeira área da lista é a principal na nota; `isJunk` barra treino de IA, banco de talentos e assistente virtual; a busca avalia tudo antes de conferir as páginas e limita 2 por empresa.
- Aprovar vaga de formulário copia a apresentação e abre `application_url` (o envio continua manual, no site). O app só pode escrever na área de transferência (`clipboard-sanitized-write`), nunca ler.
- Diagnóstico da busca: `runSearch` registra o motivo de cada exclusão (`REASONS`) e salva em `runs.details`; o histórico e a faixa da busca automática abrem esses detalhes.
- Versões: toda atualização sobe o patch em `package.json`/`package-lock.json`, vira tag `vX.Y.Z` e release no GitHub com `Kito.Setup.X.Y.Z.exe`, `Kito.X.Y.Z.exe`, `latest.yml` e o `.blockmap` (`npm run build:win`); sem os dois últimos a atualização automática para. A tag faz o GitHub anexar o `Kito-Android.apk`. Arquivo novo importado pelo app precisa entrar em `build.files` (o teste `build-files` acusa).
- E-mail sem Gmail conectado (v1.3.9): aprovar uma candidatura por e-mail vira `needs_action`; a tela abre a mensagem pronta (Gmail, Outlook ou `mailto:`) e a pessoa envia, anexa o currículo e marca "Já enviei" (`markApplied`, só se o Kito nunca reservou envio). Quem tem o Gmail configurado segue com a fila antiga e pode trocar por `POST /api/opportunities/:id/manual`. Conectar o Gmail é opcional ("Avançado" em Correio).
- Automação (busca diária e lembretes) só roda no aplicativo Windows (`desktop/main.mjs`), não em `npm start`. Estado em `hub_preferences` (`automation`, `automation_state`).
- Fonte nova: adicionar em `job-sources/index.mjs`, em `JOB_SOURCE_IDS` e em `JOB_SOURCES` (`public/app.js`). `upgradeSources` liga a fonte para quem já tinha lista salva.
- `public/app.js` é um arquivo único grande; `render()` refaz a view inteira a cada atualização. Ao mexer, preserve foco e seleção (ver `load()`).
- CSS em quatro arquivos (`style.css`, `liquid.css`, `professional.css`, `kito.css`) sobrepostos. Prefira editar a camada que já controla o componente antes de criar regras novas.
- Extrato do banco (v1.3.11, `statement-import.mjs` + `importStatement` em `hub.mjs`): OFX (SGML 1.x ou XML, latin-1 ou UTF-8) e CSV, com prévia antes de gravar. Os lançamentos vão para `hub_transactions` com `source_key` (não repete ao reimportar) e `import_batch` (permite desfazer). Pagamento de fatura e aplicação/resgate ficam de fora para não somar duas vezes. O Pluggy virou opção avançada em Finanças (quem já conectou vê a tela antiga).
- Assistente de finanças (`finance-assistant.mjs`, painel "Pergunte ao Kito" em Finanças): o Kito calcula os números e o Groq (`openai/gpt-oss-120b`, reserva `-20b`) só os explica. Cada pessoa usa a própria chave grátis, guardada com `safeStorage` em `groq-credentials.bin` e conferida em `GET /models` antes de salvar; nunca vai ao renderer. Só totais e categorias saem do PC (`assistantContext`): nunca lançamentos, nomes de Pix/lojas, bancos ou contas. A NVIDIA foi descartada: os termos do teste proíbem dados financeiros e uso em produção. Sem chave, só "no que gastei mais" responde (`localAnswer`).
- Configurações (v1.3.12): quatro seções em `settingsBody` (`state.settingsSection`: geral, conta, vagas, sobre). Para abrir direto numa delas use a ação `go-settings-<seção>`; ajuste novo entra na seção do assunto, não numa lista única.
- Sincronização PC↔celular (v1.1.10): a conta é criada em Configurações → "Conta e celular" (só no PC); o celular entra com endereço (IP:4518), e-mail e senha em Configurações → Conta. `syncExchange({base,dirty,data})`: sem alterações no celular devolve o snapshot do PC; com alterações e PC igual ao último `base`, aplica o celular (upsert por id, preservando campos que só o PC tem: notas e prioridade de tarefas, notas de espaços); se os dois mudaram, une (`mergeInto`) sem apagar. Vagas e tema do celular ficam em `hub_preferences` (`mobile_jobs`, `mobile_settings`); candidaturas do PC não vão ao celular. Só funciona no mesmo Wi-Fi, com o Kito aberto, e o Windows pede liberação no firewall (rede privada) na primeira vez. A rede local usa HTTP simples: o celular nativo precisa de `CapacitorHttp`, `NSAllowsLocalNetworking` (iOS) e `usesCleartextTraffic` (Android); o PWA em https não consegue falar com ela.
- `npm audit`: 6 avisos moderados só em dependência de build (`electron-builder` → `minimatch`). A correção sugerida é breaking (downgrade para electron-builder 25); não aplicar sem avaliar.
- O versionamento de `package.json` (`wnd-vagas`) e o `productName` (`Kito`) são diferentes. Mantenha a diferença a menos que haja decisão de renomear.
- `hub.mjs` e `core.mjs` abrem o mesmo arquivo SQLite com conexões separadas (WAL + busy_timeout). Mantenha essa convenção.

- Conta na nuvem (v1.2.0): login Google/GitHub pelo Supabase (`cloud.mjs` no PC, `mobile/src/cloud.js` no celular), PKCE, retorno em `http://127.0.0.1:4519/auth/callback` e `br.net.wnd.kito://auth/callback` (os dois precisam estar em Redirect URLs no Supabase). Tokens ficam no processo principal (`cloud-session.bin`, safeStorage); só a chave publishable vai no código. Cópia na conta (v1.3.0, `cloud-backup.mjs` no PC, `mobile/src/backup.js` no celular, tabela em `supabase/schema.sql` com RLS): o usuário pediu que TODOS os dados subam, inclusive lançamentos e conexões dos bancos (isto é diferente do assistente, que só manda totais). Uma linha por conta e aparelho (desktop/mobile), com `rev`: conflito nunca sobrescreve, o usuário escolhe. Restaura sozinho só num banco vazio; candidatura aprovada volta como `pending_review` para não haver envio. Por decisão do usuário ("tudo tem que ficar salvo"), sobem também: currículos da pasta (`data.files`, 5 MB por arquivo, 15 MB no total), chaves do Pluggy, Groq e Gmail, ajustes da tela e iniciar com o Windows (`data.secrets`) e a conta da rede local. Desde a v1.3.7 a cópia sobe **cifrada no aparelho** (`public/vault.js`, usado por PC e celular: PBKDF2-SHA256 600 mil + AES-256-GCM, envelope `{format:'kito-enc'}` na coluna `data`). Sem a senha da cópia nada sobe (`locked: create|unlock`); a chave derivada fica em `cloud-vault.bin` (safeStorage) no PC e nas Preferences no celular. Cópia antiga sem cifra ainda é lida e é regravada cifrada. Esqueceu a senha: só dá para apagar a cópia (`reset`). PC e celular têm cada um a sua linha e a sua senha. Nunca volte a enviar `data` em texto puro. Chave ou ajuste novo precisa entrar em `VALID` e em `secrets` (`desktop/main.mjs`). Tabela nova no banco local precisa entrar em `TABLES`.
- Movimento (v1.3.4, `public/motion.js`, importado também pelo celular): 19 regras de design de apps a pedido do usuário. `render()` roda a cada atualização, então animação só dispara quando a página muda ou um valor muda (o teste de UI confere). Sem cara de jogo, nada bloqueia o toque, "reduzir movimento" desliga os efeitos, gesto nunca apaga nem envia, e só há um botão `.primary` por página (o teste confere).

## Antes de commitar

1. `npm test` (e `cd mobile && npm test` se tocou no mobile).
2. Se mexeu em `public/`, teste no navegador ou via `npm run desktop`.
3. Não inclua arquivos de dados, credenciais ou `release/`.
4. Mensagem de commit no estilo do histórico (`fix: …`, `feat: …`, `ci: …`).

- Celular pela conta (v1.3.17): "Trazer dados do computador" lê a linha `desktop` (só GET) com a senha da cópia do PC e converte em `mobile/src/from-computer.js`. Coluna nova que vá para o celular muda `snapshot()` e `fromComputer` juntos (o teste compara os dois). Atualização automática: `desktop/self-update.mjs`, só a pedido; APK assinado no `android.yml` (segredos `KITO_KEYSTORE_*`).
- Abertura (v1.3.18): a janela aparece antes de tudo com `desktop/boot.html` (mesmo `#kito-splash` e `kito-actor.js` da página do app, que continua sem repetir a entrada); servidor e banco carregam depois. Voltando da bandeja, `kitoActor.replay()` passa por cima; um clique só a fecha. Nada lento antes de `openMainWindow`, e IPC que a primeira tela use é registrado antes dela.
- Calendário (v1.4.1): tabela `hub_events` (separada da rotina, que é diária e vai ao celular). Repetição em `public/agenda.js` (sem import/export: a tela carrega como script e o `hub.mjs` importa o mesmo arquivo; datas em texto, contas em UTC). Excluir um dia só grava a data em `skips`; `eventDays` pula. Prazos de tarefa e contas a pagar aparecem no mês. Aviso por compromisso em `dueEvents` (`automation.mjs`, estado `reminded_events`). Ainda não vai ao celular.
- Suporte (v1.3.15): `desktop/error-log.mjs` grava `erros.log` no userData sempre passando por `redact` (nada de e-mail, chave, endereço ou pasta pessoal) e nada é enviado sozinho; "Relatar um problema" abre uma issue pública só com versão e Windows. "Excluir a conta" chama a função `delete_my_account` de `supabase/schema.sql` (precisa ser rodada no SQL Editor; sem ela o app avisa e não apaga nada). `desktop/startup-repair.mjs` corrige o início automático que abre versão antiga, só na cópia instalada em `%LOCALAPPDATA%\Programs\Kito`.
