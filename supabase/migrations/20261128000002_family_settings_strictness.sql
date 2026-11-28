-- Tatá IA · M-33 · rigor geral da família (estrito ou padrão). As categorias da política continuam sendo do app.
alter table public.family_settings
  add column strictness text not null default 'standard' check (strictness in ('standard', 'strict'));

-- Limite diário: mensagens por dia, por criança, de 1 a 200 (null = padrão do app, 200).
alter table public.family_settings drop constraint if exists family_settings_daily_limit_check;
alter table public.family_settings
  add constraint family_settings_daily_limit_check check (daily_limit is null or (daily_limit between 1 and 200));
