# Kito: o que falta para ser um app de verdade

Feito / Falta / Decisão (depende do dono do projeto). Situação em 13/12/2026, versão 1.3.11.

## Feito
- Correções de primeiro uso (1.3.6).
- Cópia na conta cifrada no aparelho (1.3.7 e 1.3.8).
- Candidatura pelo e-mail da própria pessoa, sem configurar o Gmail (1.3.9 e 1.3.10).
- Importação de extrato OFX/CSV; Pluggy como opção avançada (1.3.11).

## 1. Qualquer pessoa consegue instalar
- [ ] **Decisão:** assinatura do instalador Windows. Sem ela o Windows mostra o aviso do SmartScreen. Certificado é pago.
- [ ] Atualização automática (hoje o app só avisa e a pessoa baixa).
- [ ] **Decisão:** chave de assinatura do Android, guardada como segredo no GitHub e com cópia sua.
- [ ] APK em cada release, com versionCode calculado pela versão (hoje fixo em 1).
- [ ] **Decisão:** distribuir o APK direto ou publicar na Play Store.
- [ ] Página de download clara, com requisitos e passo a passo.

## 2. Qualquer pessoa consegue entrar e confiar
- [ ] **Decisão:** tela de consentimento do Google "Em produção" (em teste, usuários novos não entram). Conferir também o GitHub.
- [ ] Política de privacidade e termos de uso publicados (LGPD: há dados financeiros na cópia).
- [ ] **Decisão:** licença do repositório (não há).
- [ ] Excluir a conta e os dados pelo próprio app (hoje só dá para apagar a cópia).
- [ ] Conferir os limites dos serviços de terceiros com muitos usuários (Supabase, Groq, Pluggy, fontes de vagas).

## 3. Funciona no dia a dia
- [ ] Restauração testada num segundo computador real.
- [ ] Entrar no celular e receber os dados do PC.
- [ ] Extrato testado com arquivo real. **Decisão:** enviar um OFX ou CSV de exemplo.
- [ ] OFX e CSV do mesmo período não repetirem lançamentos; ignorar datas futuras; reconhecer Pix entre contas próprias.
- [ ] Lançamento importado aparecer como "Extrato", não "Manual".
- [ ] "Iniciar com o Windows" apontar para o app instalado, não para uma versão antiga baixada.

## 4. Dá para dar suporte
- [ ] Forma de relatar problema de dentro do app, com versão e sem dados pessoais.
- [ ] Registro local de erros que a pessoa possa anexar.
- [ ] Guia curto para quem está começando.

## Ordem sugerida
1. Privacidade, termos e Google em produção.
2. APK assinado.
3. Atualização automática e exclusão de conta.
4. Testes reais (segundo PC, celular, extrato).
5. Suporte e página de download.
