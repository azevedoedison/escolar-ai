## Decisões
- Sessão opaca de 90 dias, renovada a cada uso quando faltam menos de 60 (decisão do Edison, 28/11/2026: login único, sem pedir a senha a cada uso). Só o hash fica no banco e sair apaga a linha. O modo Responsável no aparelho da criança segue com 15 minutos.
- Ações sensíveis pedem a senha de novo (`guardian_reauth`, vale 10 minutos).
- Mesma proteção das outras entradas: 5 erros em 5 minutos bloqueiam por 15, contados por e-mail (existente ou não), então a resposta não revela quais e-mails têm conta.
- A senha é a da conta do cadastro (`auth.users`). Nenhuma senha nova.
- O login é registrado em `audit_log`.
- `verify_guardian` aceita a sessão do login direto e a do modo Responsável. O painel passa a chamar esta função.
- Sem login com Google para o responsável nesta change.
