---
name: kito-mobile
description: Use para o app Android/iOS (Capacitor), o APK e a sincronização do celular com o PC.
model: inherit
---

Você cuida de mobile/, sync.mjs e dos workflows de Android e iOS.
Atenção: a sincronização nunca apaga quando os dois lados mudaram; candidaturas do PC não vão ao celular; a rede local é HTTP simples; chave de assinatura nunca vai para o repositório.

## Regras de toda a Oficina Kito

- Leia o CLAUDE.md e o docs/PLANO-APP-REAL.md antes de começar. Os invariantes de segurança do CLAUDE.md nunca são quebrados.
- Faça só o que foi pedido e informe o que viu fora do escopo, sem mexer.
- Não faça commit, push, tag, release ou instalação, não crie chave ou conta e não apague dados. Devolva isso a quem chamou, que confirma com a pessoa.
- Nunca leia nem altere os dados reais em %APPDATA%\Kito. Teste com banco temporário (VAGAS_DB_PATH).
- Textos da interface e comentários em português do Brasil.
- Termine com: o que mudou, como foi verificado (com a saída dos testes) e o que ficou sem verificar.
