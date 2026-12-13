# Limites dos serviços que o Kito usa

Conferido em 13/12/2026. Os valores mudam: revise antes de divulgar o app.

## O que limita o projeto (compartilhado por todos)

**Supabase, plano grátis** (login e cópia na conta): 500 MB de banco, 5 GB de saída por mês, 50 mil usuários ativos e **o projeto é pausado após 1 semana sem uso**. Pausado, ninguém entra nem salva cópia até ser reativado no painel.

A cópia fica dentro do banco. Com currículos no limite (15 MB), uma cópia cifrada ocupa perto de 27 MB: cabem **cerca de 18 cópias**. Com cópias de 1 a 2 MB, algumas centenas. Antes de divulgar para muita gente: plano pago, ou mover os currículos para o armazenamento de arquivos.

## Limites por pessoa (cada um usa a própria chave)

- **Groq** (`openai/gpt-oss-120b`, grátis): 30 pedidos por minuto, mil por dia, 8 mil tokens por minuto e 200 mil por dia.
- **Pluggy:** não foi possível confirmar em fonte oficial. Há teste gratuito por poucos dias; o uso contínuo depende do plano da Pluggy.
- **Gmail:** sem a tela de consentimento "Em produção" e verificada pelo Google, só usuários de teste entram.

## Fontes de vagas

Cada computador consulta direto, uma vez por dia na busca automática e a cada clique em "Buscar vagas". O Kito mostra a fonte e o link do anúncio original.

| Fonte | O que pede |
| --- | --- |
| Remotive | Citar e ligar ao anúncio; no máximo ~4 consultas por dia e 2 por minuto; vagas com 24 h de atraso. O Kito faz uma consulta por busca |
| Remote OK | Link para o anúncio no Remote OK e citar a fonte |
| Jobicy | Crédito com link; candidatura pelo endereço original |
| Himalayas | Usar o link de candidatura sem alterar e citar a fonte; limite por minuto e por dia (sem chave é menor) |
| Arbeitnow | "Não abuse"; link de volta; uso comercial pede contato |
| We Work Remotely | Feed RSS público; não encontrei termos específicos do feed |
| Working Nomads | Lista pública; os termos do site não falam do uso da lista |
| Remotar | API do próprio site, sem documentação pública: pode mudar ou ser bloqueada |

Se o Kito um dia for cobrado, revise estes termos: alguns restringem uso comercial.
