-- Migration: Editable Subscription Plans, WaCoin Packages, Credit Consumption & Square Sandbox defaults

-- 1. Editable Subscription Plans table
create table if not exists public.subscription_plans (
  id text primary key,
  name text not null,
  description text not null default '',
  price_cop integer not null default 0,
  price_usd_cents integer not null default 0,
  included_wacoins integer not null default 100,
  max_numbers integer not null default 1,
  max_bots integer not null default 1,
  duration_days integer not null default 30,
  badge text,
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.subscription_plans enable row level security;

drop policy if exists "Public read subscription plans" on public.subscription_plans;
create policy "Public read subscription plans"
  on public.subscription_plans for select
  using (true);

drop policy if exists "Superadmin manage subscription plans" on public.subscription_plans;
create policy "Superadmin manage subscription plans"
  on public.subscription_plans for all
  using (is_superadmin())
  with check (is_superadmin());

insert into public.subscription_plans (
  id, name, description, price_cop, price_usd_cents, included_wacoins,
  max_numbers, max_bots, duration_days, badge, features, sort_order
) values
(
  'free',
  'Prueba Gratuita',
  '7 días gratis con créditos iniciales para probar ZonaWa',
  0, 0, 100, 1, 1, 7, null,
  '["1 número de WhatsApp","1 bot de IA activo","100 WaCoins de bienvenida","Vigencia de 7 días calendario"]'::jsonb,
  0
),
(
  'starter',
  'Emprendedor',
  'Ideal para negocios que automatizan su atención inicial',
  49000, 1200, 1000, 2, 2, 30, null,
  '["2 números de WhatsApp","2 bots de IA activos","1.000 WaCoins incluidos / mes","Handoff humano y consumo en vivo"]'::jsonb,
  1
),
(
  'growth',
  'Crecimiento',
  'Para equipos con múltiples líneas e integración CRM',
  119000, 2900, 3000, 4, 4, 30, 'Recomendado',
  '["4 números de WhatsApp","4 bots de IA activos","3.000 WaCoins incluidos / mes","CRM Link API + Webhooks HMAC"]'::jsonb,
  2
),
(
  'scale',
  'Empresarial',
  'Capacidad máxima y alto volumen de créditos',
  249000, 5900, 8000, 6, 6, 30, 'Máxima capacidad',
  '["6 números de WhatsApp","6 bots de IA activos","8.000 WaCoins incluidos / mes","Soporte prioritario dedicado"]'::jsonb,
  3
)
on conflict (id) do nothing;

-- 2. Editable WaCoin Packages table
create table if not exists public.wacoin_packages (
  id text primary key,
  name text not null,
  wacoins integer not null,
  bonus_wacoins integer not null default 0,
  price_cop integer not null,
  price_usd_cents integer not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.wacoin_packages enable row level security;

drop policy if exists "Public read wacoin packages" on public.wacoin_packages;
create policy "Public read wacoin packages"
  on public.wacoin_packages for select
  using (true);

drop policy if exists "Superadmin manage wacoin packages" on public.wacoin_packages;
create policy "Superadmin manage wacoin packages"
  on public.wacoin_packages for all
  using (is_superadmin())
  with check (is_superadmin());

insert into public.wacoin_packages (
  id, name, wacoins, bonus_wacoins, price_cop, price_usd_cents, sort_order
) values
('pack_500',  'Recarga Básica',  500,  0,    19000,  500,  1),
('pack_2000', 'Recarga Pro',     2000, 250,  59000,  1500, 2),
('pack_5000', 'Recarga Volumen', 5000, 1000, 129000, 3200, 3)
on conflict (id) do nothing;

-- 3. Extend app_settings with WaCoin consumption controls & configure Square Sandbox + Production IDs
alter table public.app_settings
  add column if not exists wacoin_cost_per_message integer not null default 1,
  add column if not exists require_wacoins_for_bot boolean not null default true,
  add column if not exists square_production_application_id text not null default '',
  add column if not exists square_production_location_id text not null default '';

update public.app_settings
set payment_provider = 'square',
    payment_mode = 'sandbox',
    square_application_id = 'sandbox-sq0idb-Wc1ZBaBfeT42eni_-ACaSA',
    square_location_id = 'LX1S9SMMRPW1P',
    square_production_application_id = 'sq0idp-ZXH976va3l-A-NtNtArNNg',
    square_production_location_id = 'LPAW66Z6TTF1Y',
    updated_at = now()
where id = 1;

-- 4. Update get_user_plan_limits to read limits dynamically from subscription_plans
drop function if exists public.get_user_plan_limits(uuid);
create or replace function public.get_user_plan_limits(p_user_id uuid)
returns table(max_numbers integer, max_bots integer, is_expired boolean, suspended boolean, wacoin_balance integer)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_plan text;
  v_role text;
  v_trial_end timestamptz;
  v_plan_end timestamptz;
  v_suspended boolean;
  v_balance integer;
  v_max_num integer;
  v_max_bot integer;
  v_mapped_plan text;
begin
  select p.plan, p.role, p.trial_ends_at, p.plan_expires_at, p.is_suspended, p.wacoin_balance
  into v_plan, v_role, v_trial_end, v_plan_end, v_suspended, v_balance
  from public.profiles p
  where p.id = p_user_id;

  if v_role = 'superadmin' then
    return query select 10, 10, false, false, coalesce(v_balance, 999999);
    return;
  end if;

  if coalesce(v_suspended, false) then
    return query select 0, 0, true, true, coalesce(v_balance, 0);
    return;
  end if;

  v_mapped_plan := case
    when v_plan = 'basic' then 'free'
    when v_plan = 'gold' then 'growth'
    when v_plan = 'premium' then 'scale'
    else coalesce(v_plan, 'free')
  end;

  select sp.max_numbers, sp.max_bots
  into v_max_num, v_max_bot
  from public.subscription_plans sp
  where sp.id = v_mapped_plan;

  v_max_num := coalesce(v_max_num, 1);
  v_max_bot := coalesce(v_max_bot, 1);

  if v_mapped_plan = 'free' then
    return query select v_max_num, v_max_bot, (coalesce(v_plan_end, v_trial_end) < now()), false, coalesce(v_balance, 0);
  else
    return query select v_max_num, v_max_bot, (v_plan_end is not null and v_plan_end < now()), false, coalesce(v_balance, 0);
  end if;
end;
$$;

-- 5. Atomic WaCoin consumption RPC (called by whatsapp-webhook)
create or replace function public.consume_wacoins(
  p_user_id uuid,
  p_amount integer,
  p_description text default 'Respuesta de Agente IA'
)
returns table(ok boolean, new_balance integer)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_role text;
  v_balance integer;
  v_require boolean;
begin
  select role, wacoin_balance into v_role, v_balance
  from public.profiles
  where id = p_user_id
  for update;

  if v_role = 'superadmin' then
    return query select true, coalesce(v_balance, 999999);
    return;
  end if;

  select coalesce(require_wacoins_for_bot, true) into v_require
  from public.app_settings where id = 1;

  if coalesce(v_balance, 0) < p_amount then
    if v_require then
      return query select false, coalesce(v_balance, 0);
      return;
    end if;
  end if;

  update public.profiles
  set wacoin_balance = greatest(0, wacoin_balance - p_amount),
      updated_at = now()
  where id = p_user_id
  returning profiles.wacoin_balance into v_balance;

  insert into public.wacoin_transactions (user_id, amount, type, description)
  values (p_user_id, -p_amount, 'usage', p_description);

  return query select true, v_balance;
end;
$$;

-- 6. Superadmin RPC to adjust/grant WaCoins manually
create or replace function public.admin_add_wacoins(
  target_user_id uuid,
  extra_wacoins integer,
  reason text default 'Ajuste manual de Superadmin'
)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_balance integer;
begin
  if not is_superadmin() then
    raise exception 'Unauthorized: Superadmin only';
  end if;

  update public.profiles
  set wacoin_balance = greatest(0, wacoin_balance + extra_wacoins),
      updated_at = now()
  where id = target_user_id
  returning wacoin_balance into v_balance;

  insert into public.wacoin_transactions (user_id, amount, type, description)
  values (target_user_id, extra_wacoins, 'admin_adjustment', reason);

  return v_balance;
end;
$$;
