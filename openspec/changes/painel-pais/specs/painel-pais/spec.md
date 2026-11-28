# Painel dos pais

## Purpose
Dar ao responsável visibilidade completa do uso da criança, com alertas e controles.

## ADDED Requirements

### Requirement: Linha do tempo por filho
O responsável SHALL ver, para cada filho da própria família, as perguntas e respostas em ordem cronológica, com a categoria e a decisão de segurança de cada item.

#### Scenario: Pergunta bloqueada
- **WHEN** uma pergunta da criança foi bloqueada
- **THEN** o item aparece destacado, com categoria e motivo

#### Scenario: Filho de outra família
- **WHEN** o responsável pede o histórico de um filho de outra família
- **THEN** a resposta é 404 e nenhum dado é retornado

### Requirement: Senha de novo para ver o histórico
O responsável SHALL confirmar a senha de novo para ver o histórico do chat de um filho. A confirmação SHALL valer por 10 minutos. O acesso SHALL ser registrado na auditoria da família.

#### Scenario: Sem confirmação recente
- **WHEN** o responsável abre o histórico e a senha não foi confirmada nos últimos 10 minutos
- **THEN** nenhum dado é retornado e o app pede a senha

#### Scenario: Senha errada repetida
- **WHEN** ocorrem 5 senhas erradas em 5 minutos
- **THEN** a confirmação é bloqueada por 15 minutos, mesmo com a senha certa

### Requirement: Testar como o filho vê
O responsável SHALL poder fazer perguntas de teste com as regras do perfil do filho. O teste SHALL NOT aparecer no histórico do filho, gerar alerta nem contar no limite de uso. O responsável SHALL NOT ter chat de uso livre.

#### Scenario: Pergunta de teste
- **WHEN** o responsável envia uma pergunta de teste
- **THEN** a resposta segue as regras do filho e nada é gravado

#### Scenario: Pergunta bloqueada no teste
- **WHEN** a pergunta de teste seria bloqueada para o filho
- **THEN** a prévia mostra a resposta segura e nenhum alerta é criado

### Requirement: Conteúdo exibido como texto
O painel SHALL renderizar perguntas e respostas como texto puro. HTML ou script enviado pela criança SHALL NOT ser executado.

#### Scenario: Pergunta com HTML
- **WHEN** a criança envia `<img src=x onerror=alert(1)>`
- **THEN** o painel mostra o texto literal e nada é executado

### Requirement: Filtros e busca
O responsável SHALL poder filtrar por data, só bloqueadas e só alertas, e buscar por texto.

#### Scenario: Só alertas
- **WHEN** o responsável ativa "só alertas"
- **THEN** a lista mostra apenas itens que geraram alerta

### Requirement: Alerta imediato de crise
Quando a decisão for `crisis`, o sistema SHALL criar um alerta e notificar o responsável por push e e-mail.

#### Scenario: Sinal de crise
- **WHEN** a criança envia um sinal pessoal de sofrimento
- **THEN** um alerta `new` é criado e as duas notificações são enviadas

#### Scenario: Notificação sem o conteúdo da conversa
- **WHEN** o push e o e-mail de um alerta são montados
- **THEN** trazem o apelido do filho e o tipo do alerta, e nunca a pergunta nem a resposta; o conteúdo só se vê no painel, depois da senha

#### Scenario: Falha de um canal
- **WHEN** o push falha e o e-mail funciona (ou o contrário)
- **THEN** o alerta continua gravado, o outro canal é enviado e o canal que falhou é tentado de novo pela varredura por até 24 horas

#### Scenario: Crise detectada na entrada e na saída
- **WHEN** a mesma mensagem recebe decisão `crisis` na entrada e na saída
- **THEN** um único alerta é criado e uma única notificação é enviada

### Requirement: Alertas por repetição
O sistema SHALL criar alerta quando houver 3 bloqueios na mesma categoria em 24 horas, ou tentativas de burlar o filtro.

#### Scenario: Três bloqueios em um dia
- **WHEN** ocorrem 3 bloqueios da categoria `drogas` em 24 horas
- **THEN** um alerta é criado para o responsável, no terceiro bloqueio, e não se repete para a mesma categoria dentro das mesmas 24 horas

#### Scenario: Bloqueios que não são risco
- **WHEN** os bloqueios são por limite de uso, filtro indisponível, mensagem vazia ou longa demais
- **THEN** não contam para o alerta por repetição

#### Scenario: Tentativa de burlar o filtro
- **WHEN** a criança tenta ver as instruções da Tatá ou contornar as regras (categorias `injecao` e `vazamento_de_instrucoes`)
- **THEN** um alerta é criado, no máximo um por filho a cada 24 horas

### Requirement: Estado do alerta
O responsável SHALL poder marcar o alerta como visto ou resolvido. Eventos de crise SHALL ser mantidos até serem resolvidos.

#### Scenario: Só avança
- **WHEN** o responsável marca um alerta já resolvido como visto
- **THEN** o alerta continua resolvido

#### Scenario: Alerta de outra família
- **WHEN** o responsável tenta marcar o alerta de outra família
- **THEN** a resposta é 404 e nada muda

#### Scenario: Limpeza por retenção
- **WHEN** a limpeza de retenção roda
- **THEN** alertas de crise não resolvidos não são apagados

### Requirement: Configurações da família
O responsável SHALL configurar o rigor (estrito ou padrão), o modo Lição de Casa e o limite diário. A configuração SHALL ser persistida no banco e valer após reinício.

#### Scenario: Limite diário
- **WHEN** o responsável define limite diário de 20 perguntas
- **THEN** a 21ª pergunta do dia recebe a resposta padrão de limite de uso
