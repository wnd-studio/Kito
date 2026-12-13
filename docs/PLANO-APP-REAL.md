# Kito: o que falta para ser um app de verdade

Feito / Falta / Decisão (depende do dono do projeto). Situação em 13/12/2026, versão 1.3.17.

## Feito
- Correções de primeiro uso (1.3.6).
- Cópia na conta cifrada no aparelho (1.3.7 e 1.3.8).
- Candidatura pelo e-mail da própria pessoa, sem configurar o Gmail (1.3.9 e 1.3.10).
- Importação de extrato OFX/CSV; Pluggy como opção avançada (1.3.11).
- Atualização automática, APK assinado em cada release, excluir a conta, suporte, privacidade, termos, licença e guia (1.3.15 a 1.3.17).

## 1. Qualquer pessoa consegue instalar
- [ ] **Decisão:** assinatura do instalador Windows. Sem ela o Windows mostra o aviso do SmartScreen. Certificado é pago.
- [x] Atualização automática no app instalado, com confirmação antes de reiniciar.
- [x] Chave de assinatura do Android nos segredos do GitHub. **Falta:** guardar uma cópia fora deste PC.
- [x] APK em cada release, com versionCode calculado pela versão.
- [x] Distribuição: APK direto, sem Play Store.
- [x] Download pelo README e pelo [Comece aqui](COMECE-AQUI.md).

## 2. Qualquer pessoa consegue entrar e confiar
- [ ] **Decisão:** tela de consentimento do Google "Em produção" (em teste, usuários novos não entram). Conferir também o GitHub.
- [x] Política de privacidade e termos publicados (sem revisão jurídica).
- [x] Licença: todos os direitos reservados.
- [x] Excluir a conta pelo app do Windows. **Falta:** rodar `supabase/schema.sql` no SQL Editor; no celular não há o botão.
- [x] Limites conferidos em [LIMITES.md](LIMITES.md). O Supabase grátis comporta poucas cópias grandes.

## 3. Funciona no dia a dia
- [ ] Restauração testada num segundo computador real.
- [x] Entrar no celular e receber os dados do PC ("Trazer dados do computador"). **Falta:** testar num aparelho real.
- [ ] Extrato testado com arquivo real. **Decisão:** enviar um OFX ou CSV de exemplo.
- [x] OFX e CSV do mesmo período não repetem lançamentos; datas futuras ficam de fora.
- [ ] Reconhecer Pix entre contas próprias no extrato importado.
- [x] Lançamento importado aparece como "Extrato".
- [x] "Iniciar com o Windows" aponta para o app instalado.

## 4. Dá para dar suporte
- [x] Relatar problema de dentro do app, com versão e sem dados pessoais.
- [x] Registro local de erros que a pessoa pode anexar.
- [x] Guia curto para quem está começando.

## O que depende de você
1. Rodar `supabase/schema.sql` no Supabase.
2. Google: colocar a tela de consentimento "Em produção", com o link da política de privacidade.
3. Copiar a chave do Android para um pendrive ou gerenciador de senhas.
4. Testar no celular, num segundo PC e com um extrato real.
5. Decidir sobre o certificado pago do Windows.
