-- Migration: Comprehensive MVP Security, Privilege Isolation & Atomic Data Integrity Hardening
-- Created At: 2026-12-02T12:20:00-06:00

-- ============================================================================
-- 1. PROTECT PRIVILEGED COLUMNS ON public.profiles (PREVENT CLIENT ESCALATION)
-- ============================================================================
-- Regular authenticated users can only update personal fields (first_name, last_name,
-- phone, company_name, timezone, wacoin_auto_consume). Privileged fields (role, plan,
-- wacoin_balance, trial_ends_at, plan_expires_at, is_suspended, referral_code,
-- referred_by, email) can ONLY be modified by service_role or superadmin.

create or replace function public.tr_protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_jwt_role text;
begin
  -- Allow trusted backend/database contexts (service_role, postgres, triggers) or verified superadmin
  v_jwt_role := coalesce(auth.role(), '');
  if current_user in ('postgres', 'supabase_admin', 'supabase_auth_admin')
     or v_jwt_role = 'service_role'
     or public.is_superadmin() then
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'Forbidden: cannot modify role';
  end if;

  if new.plan is distinct from old.plan then
    raise exception 'Forbidden: cannot modify subscription plan directly';
  end if;

  if new.wacoin_balance is distinct from old.wacoin_balance then
    raise exception 'Forbidden: cannot modify wacoin_balance directly';
  end if;

  if new.trial_ends_at is distinct from old.trial_ends_at then
    raise exception 'Forbidden: cannot modify trial_ends_at';
  end if;

  if new.plan_expires_at is distinct from old.plan_expires_at then
    raise exception 'Forbidden: cannot modify plan_expires_at';
  end if;

  if new.is_suspended is distinct from old.is_suspended then
    raise exception 'Forbidden: cannot modify suspension status';
  end if;

  if new.referral_code is distinct from old.referral_code then
    raise exception 'Forbidden: cannot modify referral_code';
  end if;

  if new.referred_by is distinct from old.referred_by then
    raise exception 'Forbidden: cannot modify referred_by';
  end if;

  if new.email is distinct from old.email then
    raise exception 'Forbidden: cannot modify account email directly';
  end if;

  return new;
end;
$$;

drop trigger if exists tr_protect_profile_columns on public.profiles;
create trigger tr_protect_profile_columns
  before update on public.profiles
  for each row execute function public.tr_protect_profile_privileged_columns();

-- Tighten profiles RLS: split ALL into explicit SELECT / INSERT / UPDATE (never client DELETE)
drop policy if exists "Propietario de Perfil" on public.profiles;
drop policy if exists "Lectura Total Superadmin" on public.profiles;
drop policy if exists "Actualización Total Superadmin" on public.profiles;
drop policy if exists "Inserción Propia de Perfil" on public.profiles;

create policy "Lectura de Perfil Propio o Superadmin"
  on public.profiles for select
  using (auth.uid() = id or public.is_superadmin());

create policy "Inserción Propia de Perfil"
  on public.profiles for insert
  with check (
    auth.uid() = id
    and coalesce(role, 'user') = 'user'
    and coalesce(plan, 'free') in ('free', 'basic')
    and coalesce(is_suspended, false) = false
  );

create policy "Actualización Segura de Perfil"
  on public.profiles for update
  using (auth.uid() = id or public.is_superadmin())
  with check (auth.uid() = id or public.is_superadmin());


-- ============================================================================
-- 2. ENFORCE REGISTRATION & MAINTENANCE GATES AT DATABASE AUTH TRIGGER LEVEL
-- ============================================================================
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
  reg_enabled boolean;
begin
  select coalesce(registration_enabled, true), coalesce(free_trial_days, 7)
  into reg_enabled, trial_days
  from public.app_settings
  where id = 1;

  if coalesce(reg_enabled, true) = false and lower(coalesce(new.email, '')) <> 'zonadinero@gmail.com' then
    raise exception 'El registro de nuevas cuentas está deshabilitado temporalmente.';
  end if;

  ref_code := new.raw_user_meta_data->>'referral_code';
  if ref_code is not null and length(trim(ref_code)) > 0 then
    select id into ref_by_id
    from public.profiles
    where referral_code = upper(trim(ref_code))
    limit 1;
  end if;

  insert into public.profiles (id, email, first_name, last_name, timezone, referred_by, plan, role, trial_ends_at)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'first_name', new.raw_user_meta_data->>'given_name', split_part(new.email, '@', 1), 'Usuario'),
    coalesce(new.raw_user_meta_data->>'last_name', new.raw_user_meta_data->>'family_name', ''),
    'America/Bogota',
    ref_by_id,
    'free',
    'user',
    now() + make_interval(days => coalesce(trial_days, 7))
  );
  return new;
end;
$$;


-- ============================================================================
-- 3. CRYPTOGRAPHICALLY STRONG SECRETS & SERVICE-ROLE-ONLY AI KEY DECRYPTION
-- ============================================================================
-- Upgrade default webhook_secret from weak md5(random()) to CSPRNG 32-char hex (128-bit)
alter table public.whatsapp_numbers
  alter column webhook_secret set default encode(extensions.gen_random_bytes(16), 'hex');

-- Backfill any empty or short webhook_secret on existing numbers
update public.whatsapp_numbers
set webhook_secret = encode(extensions.gen_random_bytes(16), 'hex')
where webhook_secret is null or length(trim(webhook_secret)) < 16;

-- Upgrade referral_code generation to CSPRNG
create or replace function public.tr_handle_profile_before_insert()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.referral_code is null or length(trim(new.referral_code)) = 0 then
    new.referral_code := upper(encode(extensions.gen_random_bytes(4), 'hex'));
  end if;

  -- Prevent self-referral or arbitrary client-supplied initial balances/roles
  if new.referred_by = new.id then
    new.referred_by := null;
  end if;

  if lower(coalesce(new.email, '')) <> 'zonadinero@gmail.com' then
    new.role := 'user';
    new.plan := 'free';
  end if;

  new.wacoin_balance := 100;
  if new.referred_by is not null then
    new.wacoin_balance := new.wacoin_balance + 50;
  end if;

  return new;
end;
$$;

-- Restrict decrypted_ai_connections strictly to service_role (never expose plaintext keys to client JWTs)
create or replace view public.decrypted_ai_connections
with (security_invoker = true) as
select
  id,
  user_id,
  provider,
  case
    when auth.role() = 'service_role'
      then extensions.pgp_sym_decrypt(
        decode(api_key, 'base64'),
        coalesce(nullif(current_setting('app.settings.encryption_key', true), ''), 'fallback-development-encryption-key')
      )
    else '***'
  end as api_key,
  nickname,
  is_active,
  default_model,
  created_at
from public.ai_connections;

revoke all on public.decrypted_ai_connections from public, anon, authenticated;
grant select on public.decrypted_ai_connections to service_role;


-- ============================================================================
-- 4. IMMUTABLE LEDGERS & AUDIT LOGS (READ-ONLY FOR CLIENTS)
-- ============================================================================
-- 4a. wacoin_transactions: clients can ONLY read their own history; writes only via service_role / SECURITY DEFINER RPCs
drop policy if exists "Propietario de Transacciones" on public.wacoin_transactions;
drop policy if exists "Inserción Transacciones Superadmin" on public.wacoin_transactions;
drop policy if exists "Lectura Propia de Transacciones WaCoin" on public.wacoin_transactions;

create policy "Lectura Propia de Transacciones WaCoin"
  on public.wacoin_transactions for select
  using (auth.uid() = user_id or public.is_superadmin());

-- 4b. usage_logs: clients can ONLY read their own AI token logs; cannot forge or delete billing/usage history
drop policy if exists "Propietario de Logs de Consumo" on public.usage_logs;
drop policy if exists "Lectura Propia de Logs de Consumo" on public.usage_logs;

create policy "Lectura Propia de Logs de Consumo"
  on public.usage_logs for select
  using (auth.uid() = user_id or public.is_superadmin());

-- 4c. audit_logs: clients can ONLY read their own audit trail; cannot tamper or erase security events
drop policy if exists "Propietario de Logs de Auditoría" on public.audit_logs;
drop policy if exists "Lectura Propia de Logs de Auditoría" on public.audit_logs;

create policy "Lectura Propia de Logs de Auditoría"
  on public.audit_logs for select
  using (auth.uid() = user_id or public.is_superadmin());

-- 4d. Ensure explicit WITH CHECK on tenant-owned mutable tables
drop policy if exists "Propietario de Conexiones IA" on public.ai_connections;
create policy "Propietario de Conexiones IA"
  on public.ai_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Propietario de Números WhatsApp" on public.whatsapp_numbers;
create policy "Propietario de Números WhatsApp"
  on public.whatsapp_numbers for all
  using (auth.uid() = user_id or public.is_superadmin())
  with check (auth.uid() = user_id or public.is_superadmin());

drop policy if exists "Propietario de Agentes IA" on public.agents;
create policy "Propietario de Agentes IA"
  on public.agents for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);


-- ============================================================================
-- 5. URL VALIDATION CONSTRAINTS ON CRM WEBHOOKS (DEFENSE-IN-DEPTH AGAINST SSRF)
-- ============================================================================
alter table public.crm_webhooks drop constraint if exists crm_webhooks_https_url_check;
alter table public.crm_webhooks
  add constraint crm_webhooks_https_url_check
  check (
    url ~* '^https://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]{1,5})?(/.*)?$'
    and url !~* '^https://(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)'
  );


-- ============================================================================
-- 6. HARDENED & ATOMIC RPC FUNCTIONS (LOCKED DOWN PERMISSIONS)
-- ============================================================================

-- 6a. Lock down get_user_plan_limits so a user can only inspect their own limits (unless service_role/superadmin)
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
  if coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and auth.uid() is distinct from p_user_id
     and not public.is_superadmin() then
    raise exception 'Forbidden: cannot query another tenant plan limits';
  end if;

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

revoke all on function public.get_user_plan_limits(uuid) from public, anon;
grant execute on function public.get_user_plan_limits(uuid) to authenticated, service_role;


-- 6b. Hardened consume_wacoins: strictly positive amount & executable ONLY by service_role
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
  if coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Unauthorized: service_role only';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Invalid consumption amount: must be positive integer';
  end if;

  select role, wacoin_balance into v_role, v_balance
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    return query select false, 0;
    return;
  end if;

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
  values (p_user_id, -p_amount, 'usage', coalesce(p_description, 'Respuesta de Agente IA'));

  return query select true, v_balance;
end;
$$;

revoke all on function public.consume_wacoins(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.consume_wacoins(uuid, integer, text) to service_role;


-- 6c. Atomic payment fulfillment RPC (eliminates race conditions / lost updates in Square webhooks)
create or replace function public.fulfill_payment_atomic(
  p_user_id uuid,
  p_provider text,
  p_environment text,
  p_external_payment_id text,
  p_external_customer_id text,
  p_merchant_id text,
  p_kind text,
  p_item_id text,
  p_fallback_wacoins integer default 0,
  p_fallback_amount_cop integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_prof_id uuid;
  v_new_balance integer;
  v_coins integer := 0;
  v_amount_cop integer := 0;
  v_next_end timestamptz;
  v_pack record;
  v_plan record;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Unauthorized: service_role only';
  end if;

  if p_external_payment_id is null or length(trim(p_external_payment_id)) = 0 then
    raise exception 'Missing external_payment_id';
  end if;

  -- Lock tenant profile row to serialize concurrent balance/plan updates
  select id into v_prof_id
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'tenant_not_found');
  end if;

  -- Idempotency check inside transaction
  if exists (
    select 1 from public.subscriptions
    where external_payment_id = p_external_payment_id
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  if p_kind = 'wacoin_pack' then
    select id, name, wacoins, bonus_wacoins, price_cop
    into v_pack
    from public.wacoin_packages
    where id = p_item_id;

    v_coins := case
      when v_pack.id is not null then coalesce(v_pack.wacoins, 0) + coalesce(v_pack.bonus_wacoins, 0)
      else greatest(0, coalesce(p_fallback_wacoins, 0))
    end;
    v_amount_cop := coalesce(v_pack.price_cop, p_fallback_amount_cop, 0);

    if v_coins <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'invalid_pack_coins');
    end if;

    insert into public.subscriptions (
      user_id, provider, external_payment_id, external_customer_id,
      merchant_id, environment, plan, amount_cop, status
    ) values (
      p_user_id, p_provider, p_external_payment_id, p_external_customer_id,
      p_merchant_id, p_environment, 'free', v_amount_cop, 'active'
    );

    update public.profiles
    set wacoin_balance = wacoin_balance + v_coins,
        updated_at = now()
    where id = p_user_id
    returning wacoin_balance into v_new_balance;

    insert into public.wacoin_transactions (user_id, amount, type, description)
    values (
      p_user_id,
      v_coins,
      'purchase',
      format('Compra %s (%s %s)', coalesce(v_pack.name, p_item_id), initcap(p_provider), p_environment)
    );

    return jsonb_build_object('ok', true, 'kind', 'wacoin_pack', 'credited_wacoins', v_coins, 'new_balance', v_new_balance);
  else
    select id, name, duration_days, included_wacoins, price_cop
    into v_plan
    from public.subscription_plans
    where id = p_item_id;

    if v_plan.id is null or v_plan.id = 'free' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_plan');
    end if;

    v_coins := greatest(0, coalesce(v_plan.included_wacoins, 0));
    v_amount_cop := coalesce(v_plan.price_cop, p_fallback_amount_cop, 0);
    v_next_end := greatest(now(), coalesce((select plan_expires_at from public.profiles where id = p_user_id), now()))
                  + make_interval(days => coalesce(v_plan.duration_days, 30));

    insert into public.subscriptions (
      user_id, provider, external_payment_id, external_customer_id,
      merchant_id, environment, plan, amount_cop, status, current_period_end
    ) values (
      p_user_id, p_provider, p_external_payment_id, p_external_customer_id,
      p_merchant_id, p_environment, v_plan.id, v_amount_cop, 'active', v_next_end
    );

    update public.profiles
    set plan = v_plan.id,
        plan_expires_at = v_next_end,
        wacoin_balance = wacoin_balance + v_coins,
        updated_at = now()
    where id = p_user_id
    returning wacoin_balance into v_new_balance;

    if v_coins > 0 then
      insert into public.wacoin_transactions (user_id, amount, type, description)
      values (
        p_user_id,
        v_coins,
        'subscription_credit',
        format('Créditos Plan %s (%s %s)', v_plan.name, initcap(p_provider), p_environment)
      );
    end if;

    return jsonb_build_object('ok', true, 'kind', 'plan', 'plan', v_plan.id, 'credited_wacoins', v_coins, 'new_balance', v_new_balance);
  end if;
end;
$$;

revoke all on function public.fulfill_payment_atomic(uuid, text, text, text, text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.fulfill_payment_atomic(uuid, text, text, text, text, text, text, text, integer, integer) to service_role;


-- 6d. Restrict admin RPCs strictly to authenticated users (is_superadmin() checked inside)
revoke all on function public.admin_add_user_days(uuid, integer) from public, anon;
grant execute on function public.admin_add_user_days(uuid, integer) to authenticated, service_role;

revoke all on function public.admin_add_wacoins(uuid, integer, text) from public, anon;
grant execute on function public.admin_add_wacoins(uuid, integer, text) to authenticated, service_role;
