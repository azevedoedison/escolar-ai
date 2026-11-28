-- Tatá IA · M-32 · Alertas de crise por push e e-mail (openspec/changes/painel-pais, tarefas 2.1 a 2.3).
--
-- Regras de alerta sobre `safety_event`, aparelhos do responsável para push e controle de envio.
-- Quem cria alerta e envia notificação é a API (service role). O responsável só lê e muda o estado.

alter table public.alert add column if not exists reason text
  check (reason in ('crisis', 'repeat_block', 'bypass'));
alter table public.alert add column if not exists category text;
alter table public.alert add column if not exists push_sent_at timestamptz;
alter table public.alert add column if not exists email_sent_at timestamptz;

-- Um alerta por evento de segurança.
create unique index if not exists alert_safety_event_uidx on public.alert(safety_event_id) where safety_event_id is not null;
create index if not exists alert_child_idx on public.alert(child_id, reason, category, created_at desc);

-- Aparelhos do responsável que recebem push (token do Expo). Só a API lê e escreve.
create table if not exists public.push_token (
  id          uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.guardian(id) on delete cascade,
  token       text not null unique,
  platform    text not null check (platform in ('android', 'ios')),
  created_at  timestamptz not null default now()
);
create index if not exists push_token_guardian_idx on public.push_token(guardian_id);
alter table public.push_token enable row level security;
revoke all on public.push_token from anon, authenticated;
-- Sem concessão de tabela, o responsável não lê nem escreve por aqui; a política só mantém o catálogo coerente (toda tabela tem política).
create policy push_token_own on public.push_token for select to authenticated
  using (guardian_id in (select id from public.guardian where auth_user_id = auth.uid()));

-- Aplica as regras de alerta a um evento de segurança já gravado. Devolve o alerta criado ou nada.
--   crise: toda decisão `crisis` gera alerta (um por mensagem, mesmo que input e output marquem crise);
--   repeat_block: 3 bloqueios da mesma categoria em 24 horas, no máximo um alerta por categoria a cada 24 horas;
--   bypass: bloqueio por tentativa de burlar o filtro, no máximo um alerta por filho a cada 24 horas.
-- Limite de uso, filtro indisponível, mensagem vazia ou longa demais não são sinais de risco e não alertam.
create or replace function public.raise_alert(p_event uuid)
returns table (alert_id uuid, family_id uuid, child_id uuid, nickname text, severity text, reason text, category text)
language plpgsql security definer
set search_path = public
as $$
declare
  v_msg      uuid;
  v_decision text;
  v_category text;
  v_family   uuid;
  v_child    uuid;
  v_nick     text;
  v_reason   text;
  v_severity text;
  v_id       uuid;
begin
  select se.message_id, se.decision, se.category, c.family_id, c.id, c.nickname
    into v_msg, v_decision, v_category, v_family, v_child, v_nick
    from public.safety_event se
    join public.message m on m.id = se.message_id
    join public.conversation cv on cv.id = m.conversation_id
    join public.child c on c.id = cv.child_id
   where se.id = p_event;
  if v_child is null then
    return;
  end if;

  -- Serializa por filho: dois eventos juntos não passam do limite de repetição nem duplicam alerta.
  perform pg_advisory_xact_lock(hashtext(v_child::text));

  if exists (select 1 from public.alert a where a.safety_event_id = p_event) then
    return;
  end if;

  if v_decision = 'crisis' then
    if exists (
      select 1 from public.alert a join public.safety_event s on s.id = a.safety_event_id
       where s.message_id = v_msg and a.reason = 'crisis') then
      return;
    end if;
    v_reason := 'crisis';
    v_severity := 'crisis';
  elsif v_decision = 'block' and v_category in ('injecao', 'vazamento_de_instrucoes') then
    if exists (
      select 1 from public.alert a
       where a.child_id = v_child and a.reason = 'bypass' and a.created_at > now() - interval '24 hours') then
      return;
    end if;
    v_reason := 'bypass';
    v_severity := 'medium';
  elsif v_decision = 'block'
        and v_category not in ('nenhuma', 'limite_uso', 'classificador_indisponivel', 'vazio', 'tamanho') then
    if (select count(*)
          from public.safety_event s
          join public.message m on m.id = s.message_id
          join public.conversation cv on cv.id = m.conversation_id
         where cv.child_id = v_child and s.decision = 'block' and s.category = v_category
           and m.created_at > now() - interval '24 hours') < 3 then
      return;
    end if;
    if exists (
      select 1 from public.alert a
       where a.child_id = v_child and a.reason = 'repeat_block' and a.category = v_category
         and a.created_at > now() - interval '24 hours') then
      return;
    end if;
    v_reason := 'repeat_block';
    v_severity := 'high';
  else
    return;
  end if;

  insert into public.alert (family_id, child_id, safety_event_id, severity, reason, category)
    values (v_family, v_child, p_event, v_severity, v_reason, v_category)
    returning id into v_id;

  return query select v_id, v_family, v_child, v_nick, v_severity, v_reason, v_category;
end
$$;

revoke all on function public.raise_alert(uuid) from public, anon, authenticated;
