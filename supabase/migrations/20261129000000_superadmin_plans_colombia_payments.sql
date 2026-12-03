-- Migration: Superadmin exclusive module, Colombia plans, 7-day free trial, app_settings & Square/Stripe billing

-- 1. Extend public.profiles
alter table public.profiles
  add column if not exists email text,
  add column if not exists trial_ends_at timestamptz not null default (now() + interval '7 days'),
  add column if not exists plan_expires_at timestamptz,
  add column if not exists is_suspended boolean not null default false;

-- Backfill email from auth.users
update public.profiles p
set email = u.email
from auth.users u
where p.id = u.id and (p.email is null or p.email <> u.email);

-- Update plan check constraint to support Colombia plans + legacy values
alter table public.profiles drop constraint if exists profiles_plan_check;
alter table public.profiles
  add constraint profiles_plan_check
  check (plan in ('free', 'starter', 'growth', 'scale', 'basic', 'gold', 'premium'));

-- Migrate default 'basic' to 'free' for regular users
alter table public.profiles alter column plan set default 'free';
update public.profiles set plan = 'free' where plan = 'basic' and id <> '86d4e6b9-6851-4f5d-b26e-3212af439531';

-- Promote exclusive superadmin account (zonadinero@gmail.com)
update public.profiles
set role = 'superadmin',
    plan = 'scale',
    plan_expires_at = now() + interval '10 years'
where id = '86d4e6b9-6851-4f5d-b26e-3212af439531'
  and lower(email) = 'zonadinero@gmail.com';

-- 2. Strict is_superadmin() locked to zonadinero@gmail.com
create or replace function public.is_superadmin()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  jwt_email text;
begin
  jwt_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if jwt_email <> 'zonadinero@gmail.com' then
    return false;
  end if;

  return exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'superadmin'
      and lower(coalesce(email, '')) = 'zonadinero@gmail.com'
  );
end;
$$;

-- Update handle_new_user() to store email and 7-day trial
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  ref_by_id uuid;
  ref_code text;
  trial_days integer;
begin
  ref_code := new.raw_user_meta_data->>'referral_code';

  if ref_code is not null then
    select id into ref_by_id from public.profiles where referral_code = upper(ref_code) limit 1;
  end if;

  select coalesce(free_trial_days, 7) into trial_days from public.app_settings where id = 1;
  if trial_days is null then
    trial_days := 7;
  end if;

  insert into public.profiles (id, email, first_name, last_name, timezone, referred_by, plan, trial_ends_at)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'first_name', new.raw_user_meta_data->>'given_name', split_part(new.email, '@', 1), 'Usuario'),
    coalesce(new.raw_user_meta_data->>'last_name', new.raw_user_meta_data->>'family_name', ''),
    'America/Bogota',
    ref_by_id,
    'free',
    now() + make_interval(days => trial_days)
  );
  return new;
end;
$$;

-- 3. Global app_settings table (controlled by Superadmin)
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  google_auth_enabled boolean not null default false,
  registration_enabled boolean not null default true,
  maintenance_mode boolean not null default false,
  payment_provider text not null default 'none' check (payment_provider in ('none', 'square', 'stripe')),
  payment_mode text not null default 'sandbox' check (payment_mode in ('sandbox', 'production')),
  square_application_id text not null default '',
  square_location_id text not null default '',
  stripe_publishable_key text not null default '',
  free_trial_days integer not null default 7,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, google_auth_enabled, payment_provider)
values (1, false, 'none')
on conflict (id) do nothing;

alter table public.app_settings enable row level security;

drop policy if exists "Public read app settings" on public.app_settings;
create policy "Public read app settings"
  on public.app_settings for select
  using (true);

drop policy if exists "Superadmin manage app settings" on public.app_settings;
create policy "Superadmin manage app settings"
  on public.app_settings for all
  using (is_superadmin())
  with check (is_superadmin());

-- 4. Subscriptions table (Square / Stripe / Manual)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade not null,
  provider text not null check (provider in ('square', 'stripe', 'manual')),
  external_customer_id text,
  external_subscription_id text,
  plan text not null check (plan in ('free', 'starter', 'growth', 'scale')),
  amount_cop integer not null default 0,
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled', 'pending')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists "Users view own subscriptions" on public.subscriptions;
create policy "Users view own subscriptions"
  on public.subscriptions for select
  using (auth.uid() = user_id or is_superadmin());

drop policy if exists "Superadmin manage subscriptions" on public.subscriptions;
create policy "Superadmin manage subscriptions"
  on public.subscriptions for all
  using (is_superadmin())
  with check (is_superadmin());

-- 5. Plan-based limits & 7-day trial enforcement triggers
create or replace function public.get_user_plan_limits(p_user_id uuid)
returns table(max_numbers integer, max_bots integer, is_expired boolean, suspended boolean)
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
begin
  select plan, role, trial_ends_at, plan_expires_at, is_suspended
  into v_plan, v_role, v_trial_end, v_plan_end, v_suspended
  from public.profiles
  where id = p_user_id;

  if v_role = 'superadmin' then
    return query select 10, 10, false, false;
    return;
  end if;

  if coalesce(v_suspended, false) then
    return query select 0, 0, true, true;
    return;
  end if;

  if v_plan in ('free', 'basic') then
    if coalesce(v_plan_end, v_trial_end) < now() then
      return query select 1, 1, true, false;
    else
      return query select 1, 1, false, false;
    end if;
    return;
  elsif v_plan = 'starter' then
    return query select 2, 2, (v_plan_end is not null and v_plan_end < now()), false;
    return;
  elsif v_plan in ('growth', 'gold') then
    return query select 4, 4, (v_plan_end is not null and v_plan_end < now()), false;
    return;
  elsif v_plan in ('scale', 'premium') then
    return query select 6, 6, (v_plan_end is not null and v_plan_end < now()), false;
    return;
  end if;

  return query select 1, 1, false, false;
end;
$$;

create or replace function public.check_max_whatsapp_numbers()
returns trigger
language plpgsql
as $$
declare
  total_count integer;
  lim record;
begin
  select * into lim from public.get_user_plan_limits(new.user_id);
  if lim.suspended then
    raise exception 'Tu cuenta está suspendida. Contacta a soporte.';
  end if;
  if lim.is_expired then
    raise exception 'Tu prueba gratuita o plan ha expirado. Actualiza tu plan para agregar líneas.';
  end if;

  select count(*) into total_count from public.whatsapp_numbers where user_id = new.user_id;
  if total_count >= lim.max_numbers then
    raise exception 'Límite de tu plan alcanzado: máximo % número(s) de WhatsApp.', lim.max_numbers;
  end if;
  return new;
end;
$$;

create or replace function public.check_max_active_bots()
returns trigger
language plpgsql
as $$
declare
  active_count integer;
  lim record;
begin
  if new.bot_enabled = true then
    select * into lim from public.get_user_plan_limits(new.user_id);
    if lim.suspended then
      raise exception 'Tu cuenta está suspendida. Contacta a soporte.';
    end if;
    if lim.is_expired then
      raise exception 'Tu prueba gratuita de 7 días o plan ha expirado. Actualiza tu plan para activar bots.';
    end if;

    select count(*) into active_count
    from public.whatsapp_numbers
    where user_id = new.user_id and bot_enabled = true and id <> new.id;

    if active_count >= lim.max_bots then
      raise exception 'Límite de tu plan alcanzado: máximo % bot(s) activo(s).', lim.max_bots;
    end if;
  end if;
  return new;
end;
$$;

-- 6. Superadmin RPC to add extra days manually to any user
create or replace function public.admin_add_user_days(target_user_id uuid, extra_days integer)
returns timestamptz
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_plan text;
  v_base timestamptz;
  v_new_date timestamptz;
begin
  if not is_superadmin() then
    raise exception 'Unauthorized: Superadmin only';
  end if;

  select plan,
         greatest(now(), coalesce(plan_expires_at, trial_ends_at, now()))
  into v_plan, v_base
  from public.profiles
  where id = target_user_id;

  v_new_date := v_base + make_interval(days => extra_days);

  if v_plan in ('free', 'basic') then
    update public.profiles
    set trial_ends_at = v_new_date,
        updated_at = now()
    where id = target_user_id;
  else
    update public.profiles
    set plan_expires_at = v_new_date,
        updated_at = now()
    where id = target_user_id;
  end if;

  return v_new_date;
end;
$$;
