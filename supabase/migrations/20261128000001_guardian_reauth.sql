-- Tatá IA · acesso do responsável: sessão longa + senha de novo nas ações sensíveis.
-- Decisão do Edison (28/11/2026): login único com sessão longa, sem pedir a senha a cada uso; ver o histórico
-- do chat do filho e excluir filho ou conta pedem a senha de novo.

alter table public.guardian_session add column reauth_at timestamptz;

-- Sessão de 90 dias que se renova quando faltam menos de 60 (quem usa o app não é deslogado).
create or replace function public.guardian_login(p_email text, p_password text)
returns table (status text, token text, expires_at timestamptz)
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_g     record;
  v_token text;
  v_exp   timestamptz := now() + interval '90 days';
begin
  if v_email = '' or p_password is null then
    return query select 'invalid', null::text, null::timestamptz; return;
  end if;
  if public._is_locked('guardian_login', v_email) then
    return query select 'locked', null::text, null::timestamptz; return;
  end if;

  select g.id, g.family_id, u.encrypted_password into v_g
    from public.guardian g join auth.users u on u.id = g.auth_user_id
   where lower(u.email) = v_email;
  if not found or v_g.encrypted_password is null or v_g.encrypted_password <> crypt(p_password, v_g.encrypted_password) then
    perform public._register_failure('guardian_login', v_email, 5, interval '5 minutes', interval '15 minutes');
    return query select 'invalid', null::text, null::timestamptz; return;
  end if;

  perform public._clear_failures('guardian_login', v_email);
  v_token := public._new_token();
  -- Acabou de digitar a senha: já vale como confirmação recente.
  insert into public.guardian_session (guardian_id, token_hash, expires_at, reauth_at)
    values (v_g.id, public._sha256(v_token), v_exp, now());
  insert into public.audit_log (family_id, actor, action, target)
    values (v_g.family_id, 'guardian:' || v_g.id::text, 'guardian_login', null);
  return query select 'ok', v_token, v_exp;
end
$$;

-- reauth_until: até quando a senha digitada vale para ações sensíveis (10 minutos). null = precisa pedir.
drop function public.verify_guardian(text);
drop function public.verify_guardian_session(text);

create function public.verify_guardian_session(p_token text)
returns table (guardian_id uuid, family_id uuid, reauth_until timestamptz)
language sql security definer set search_path = public, extensions
as $$
  with bump as (
    update public.guardian_session
       set expires_at = now() + interval '90 days'
     where token_hash = public._sha256(coalesce(p_token, ''))
       and expires_at > now() and expires_at < now() + interval '60 days'
    returning id
  )
  select s.guardian_id, g.family_id,
         case when s.reauth_at > now() - interval '10 minutes' then s.reauth_at + interval '10 minutes' end
    from public.guardian_session s join public.guardian g on g.id = s.guardian_id
   where s.token_hash = public._sha256(coalesce(p_token, '')) and s.expires_at > now()
$$;

-- Modo Responsável no aparelho da criança: a senha foi digitada na entrada e a sessão dura 15 minutos,
-- então vale como confirmação recente enquanto durar.
create function public.verify_guardian(p_token text)
returns table (guardian_id uuid, family_id uuid, reauth_until timestamptz)
language sql security definer set search_path = public, extensions
as $$
  select * from public.verify_guardian_session(p_token)
  union all
  select m.guardian_id, g.family_id, m.expires_at
    from public.guardian_mode_session m
    join public.guardian g on g.id = m.guardian_id
    join public.child_session s on s.id = m.session_id and s.expires_at > now()
    join public.device d on d.id = s.device_id and d.revoked_at is null
   where m.token_hash = public._sha256(coalesce(p_token, '')) and m.expires_at > now()
  limit 1
$$;

-- Digitar a senha de novo. Usa o mesmo contador do login (5 erros bloqueiam por 15 minutos).
create function public.guardian_reauth(p_token text, p_password text)
returns table (status text, reauth_until timestamptz)
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v record;
  v_key text;
begin
  select s.id, g.id as gid, g.family_id as fam, lower(u.email) as email, u.encrypted_password as pw into v
    from public.guardian_session s
    join public.guardian g on g.id = s.guardian_id
    join auth.users u on u.id = g.auth_user_id
   where s.token_hash = public._sha256(coalesce(p_token, '')) and s.expires_at > now();
  if not found then
    return query select 'unauthorized', null::timestamptz; return;
  end if;
  v_key := coalesce(v.email, '');
  if public._is_locked('guardian_login', v_key) then
    return query select 'locked', null::timestamptz; return;
  end if;
  if p_password is null or v.pw is null or v.pw <> crypt(p_password, v.pw) then
    perform public._register_failure('guardian_login', v_key, 5, interval '5 minutes', interval '15 minutes');
    return query select 'invalid', null::timestamptz; return;
  end if;
  perform public._clear_failures('guardian_login', v_key);
  update public.guardian_session set reauth_at = now() where id = v.id;
  insert into public.audit_log (family_id, actor, action) values (v.fam, 'guardian:' || v.gid::text, 'guardian_reauth');
  return query select 'ok', now() + interval '10 minutes';
end
$$;

-- Confere a senha de quem chama (Supabase Auth) antes de uma ação irreversível. Devolve o resultado em vez de
-- lançar erro: um erro desfaria a transação e o contador de tentativas não ficaria gravado.
create function public._confirm_password(p_password text) returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_pw    text;
  v_email text;
begin
  select encrypted_password, lower(email) into v_pw, v_email from auth.users where id = auth.uid();
  if v_email is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if public._is_locked('guardian_login', v_email) then
    return 'locked';
  end if;
  if p_password is null or v_pw is null or v_pw <> crypt(p_password, v_pw) then
    perform public._register_failure('guardian_login', v_email, 5, interval '5 minutes', interval '15 minutes');
    return 'invalid_password';
  end if;
  perform public._clear_failures('guardian_login', v_email);
  return 'ok';
end
$$;

-- Excluir filho e conta passam a pedir a senha de novo.
drop function public.delete_child(uuid, boolean);
drop function public.delete_account(boolean);

-- Devolve 'ok', 'invalid_password' ou 'locked'. Só apaga com 'ok'.
create function public.delete_child(p_child_id uuid, p_confirm boolean, p_password text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_family uuid := public._caller_family();
  v_s      text;
begin
  if p_confirm is not true then
    raise exception 'confirmation_required' using errcode = '22023';
  end if;
  v_s := public._confirm_password(p_password);
  if v_s <> 'ok' then return v_s; end if;
  delete from public.child where id = p_child_id and family_id = v_family;
  if not found then
    raise exception 'child_not_found' using errcode = '42501';
  end if;
  insert into public.audit_log (family_id, actor, action, target)
    values (v_family, auth.uid()::text, 'child_deleted', p_child_id::text);
  return 'ok';
end
$$;

create function public.delete_account(p_confirm boolean, p_password text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_family uuid := public._caller_family();
  v_users  uuid[];
  v_s      text;
begin
  if p_confirm is not true then
    raise exception 'confirmation_required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.guardian where auth_user_id = auth.uid() and role = 'owner') then
    raise exception 'owner_required' using errcode = '42501';
  end if;
  v_s := public._confirm_password(p_password);
  if v_s <> 'ok' then return v_s; end if;
  if exists (select 1 from public.child where family_id = v_family) then
    raise exception 'children_linked' using errcode = '23503';
  end if;
  select array_agg(auth_user_id) into v_users from public.guardian where family_id = v_family;
  delete from public.family where id = v_family;
  delete from auth.users where id = any (v_users);
  return 'ok';
end
$$;

revoke all on function public.verify_guardian_session(text), public.verify_guardian(text),
  public.guardian_reauth(text, text), public._confirm_password(text),
  public.delete_child(uuid, boolean, text), public.delete_account(boolean, text) from public;
grant execute on function public.delete_child(uuid, boolean, text) to authenticated;
grant execute on function public.delete_account(boolean, text) to authenticated;
