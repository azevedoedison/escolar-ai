## Decisões
- O painel lê apenas por rotas protegidas por RLS da família. Nenhuma rota recebe `childId` sem verificar o dono.
- Conteúdo de conversa é sempre renderizado como texto, nunca como HTML (defeito S4).
- Alertas: crise sempre; 3 bloqueios na mesma categoria em 24 horas; tentativas de burlar o filtro. Estado do alerta: novo, visto, resolvido.
- Eventos de crise ficam até os pais resolverem, mesmo com retenção menor.
- O botão "isso era para a escola" cria um item de revisão para os pais e, se aprovado, vira caso na suíte de avaliação.
- Resumo semanal gerado por IA com o mesmo modelo, usando só dados da própria família.
- Acesso do responsável (decisão do Edison, 28/11/2026): login único com sessão longa (90 dias, renovada a cada uso). O painel não pede a senha de novo em aparelho já logado. O "modo Responsável" no aparelho da criança continua como atalho de 15 minutos.
- Ações sensíveis pedem a senha de novo e a confirmação vale 10 minutos: ver o histórico do chat do filho, excluir filho e excluir conta. A senha errada usa o mesmo contador do login (5 erros bloqueiam por 15 minutos).
- O pai não tem chat de uso livre. Ele tem o painel e a prévia "testar como o filho vê": passa pelas mesmas regras do perfil do filho (idade, série, Lição de Casa, filtros de entrada e de saída), não grava conversa, mensagem nem evento, não gera alerta e não conta no limite de uso. O contexto da conversa de teste fica só na tela.
- Abrir o histórico de um filho fica registrado na auditoria da família (`history_viewed`).
- Fora desta entrega: entrar com Google ou Apple no lugar do e-mail (precisa de credenciais OAuth); hoje o login é por e-mail e senha, no app e no navegador.
- Configurações (M-33, TAT-32): um conjunto por família, valendo para todos os filhos: rigor geral (`standard` ou `strict`), Lição de Casa e limite diário de mensagens. Não há ajuste por categoria: sexualidade, drogas, violência e as demais categorias são do app (decisão de 22/11/2026). A mudança de rigor vale na próxima mensagem do filho e fica na auditoria (`settings_changed`).
- Rigor estrito: o classificador de entrada recebe a regra "temas delicados viram redirecionar" e o servidor garante isso sem depender do modelo (resposta "com cuidado" vira redirecionar, exceto acolhimento pessoal). Crise, abuso e bloqueio não mudam. O prompt de geração também fica mais conservador.
- Limite diário: de 1 a 200 mensagens por filho (200 é o padrão do app e o teto); vazio = padrão. O dia conta de meia-noite a meia-noite em São Paulo. A prévia do pai não conta no limite.

