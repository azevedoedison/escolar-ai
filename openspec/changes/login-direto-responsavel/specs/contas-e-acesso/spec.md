## ADDED Requirements

### Requirement: Login direto do responsável
O responsável SHALL poder entrar com e-mail e senha da própria conta em qualquer aparelho, sem passar pelo aparelho da criança. A sessão SHALL ser revogável ao sair.

#### Scenario: Login correto
- **WHEN** o responsável envia e-mail e senha corretos
- **THEN** recebe uma sessão que abre o painel da própria família

#### Scenario: Sair
- **WHEN** o responsável sai
- **THEN** a sessão deixa de valer na hora

#### Scenario: Dados errados
- **WHEN** o e-mail não existe ou a senha está errada
- **THEN** a resposta é a mesma nos dois casos

#### Scenario: Tentativas repetidas
- **WHEN** ocorrem 5 erros para o mesmo e-mail em 5 minutos
- **THEN** o login é bloqueado por 15 minutos, mesmo com a senha certa

### Requirement: Sessão longa do responsável
A sessão do login direto SHALL durar 90 dias e ser renovada enquanto o responsável a usa. O app SHALL NOT pedir a senha de novo em aparelho já logado, exceto em ação sensível.

#### Scenario: Uso contínuo
- **WHEN** o responsável usa o painel com a sessão a menos de 60 dias do fim
- **THEN** a sessão passa a valer 90 dias a partir do uso

### Requirement: Senha de novo em ação sensível
Ver o histórico do chat do filho, excluir filho e excluir conta SHALL exigir a senha de novo. A senha errada SHALL usar o mesmo bloqueio do login.

#### Scenario: Excluir filho com senha errada
- **WHEN** o responsável pede para excluir um filho com a senha errada
- **THEN** nada é apagado e a tentativa conta para o bloqueio
