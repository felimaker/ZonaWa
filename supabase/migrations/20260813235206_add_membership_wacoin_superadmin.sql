-- Migration: Sync membership plan, WaCoin system, superadmin role & auto-consume setting
-- Matches online schema migrations:
--   20260813221308_add_membership_plan
--   20260813222600_add_wacoin_system
--   20260813231314_add_superadmin_role
--   20260813234000_fix_superadmin_rls_recursion
--   20260813235206_add_auto_consume_setting

-- 1. Extend public.profiles with membership, WaCoin & role columns
alter table public.profiles
  add column if not exists plan text not null default 'basic',
  add column if not exists wacoin_balance integer not null default 100,
  add column if not exists referral_code text,
  add column if not exists referred_by uuid references public.profiles(id) on delete set null,
  add column if not exists role text not null default 'user',
  add column if not exists wacoin_auto_consume boolean not null default true;

-- 2. Create public.wacoin_transactions table
create table if not exists public.wacoin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade not null,
  amount integer not null,
  type text not null,
  description text not null,
  created_at timestamptz not null default now()
);

alter table public.wacoin_transactions enable row level security;

-- 3. Helper function & triggers
create or replace function public.is_superadmin()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'superadmin'
  );
end;
$$;

create or replace function public.tr_handle_profile_before_insert()
returns trigger
language plpgsql
as $$
begin
  if new.referral_code is null then
    new.referral_code := upper(substring(md5(random()::text) from 1 for 8));
  end if;

  new.wacoin_balance := 100;

  if new.referred_by is not null then
    new.wacoin_balance := new.wacoin_balance + 50;
  end if;

  return new;
end;
$$;

create or replace function public.tr_handle_profile_after_insert()
returns trigger
language plpgsql
as $$
begin
  insert into public.wacoin_transactions (user_id, amount, type, description)
  values (new.id, 100, 'signup_bonus', 'Bono de bienvenida de WaCoins');

  if new.referred_by is not null then
    insert into public.wacoin_transactions (user_id, amount, type, description)
    values (new.id, 50, 'referral_bonus', 'Bono extra por registro vía enlace de referido');

    update public.profiles
    set wacoin_balance = wacoin_balance + 100
    where id = new.referred_by;

    insert into public.wacoin_transactions (user_id, amount, type, description)
    values (new.referred_by, 100, 'referral_bonus', 'Recompensa por referir a nuevo miembro');
  end if;

  return new;
end;
$$;

drop trigger if exists tr_profile_before_insert on public.profiles;
create trigger tr_profile_before_insert
  before insert on public.profiles
  for each row execute function public.tr_handle_profile_before_insert();

drop trigger if exists tr_profile_after_insert on public.profiles;
create trigger tr_profile_after_insert
  after insert on public.profiles
  for each row execute function public.tr_handle_profile_after_insert();

-- 4. RLS Policies for superadmin & wacoin_transactions
drop policy if exists "Lectura Total Superadmin" on public.profiles;
create policy "Lectura Total Superadmin"
  on public.profiles for select
  using (is_superadmin() or (id = auth.uid()));

drop policy if exists "Actualización Total Superadmin" on public.profiles;
create policy "Actualización Total Superadmin"
  on public.profiles for update
  using (is_superadmin() or (id = auth.uid()));

drop policy if exists "Propietario de Transacciones" on public.wacoin_transactions;
create policy "Propietario de Transacciones"
  on public.wacoin_transactions for all
  using (auth.uid() = user_id);

drop policy if exists "Inserción Transacciones Superadmin" on public.wacoin_transactions;
create policy "Inserción Transacciones Superadmin"
  on public.wacoin_transactions for insert
  with check (is_superadmin() or (user_id = auth.uid()));
