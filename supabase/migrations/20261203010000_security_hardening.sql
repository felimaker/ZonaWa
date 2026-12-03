-- Migration: Security Hardening (Profiles column protection, Support Ticket update guard, Minimal Public App Settings RPC)

-- 1. Prevent regular users from self-modifying privileged columns on public.profiles
create or replace function public.tr_protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  -- Allow service_role, postgres migrations/triggers, and Master (is_superadmin)
  if current_setting('role', true) = 'service_role'
     or session_user in ('postgres', 'supabase_admin')
     or public.is_superadmin() then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.plan is distinct from old.plan
     or new.wacoin_balance is distinct from old.wacoin_balance
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.plan_expires_at is distinct from old.plan_expires_at
     or new.is_suspended is distinct from old.is_suspended
     or new.referred_by is distinct from old.referred_by
     or new.referral_code is distinct from old.referral_code then
    raise exception 'Unauthorized: no puedes modificar campos protegidos del perfil.';
  end if;

  return new;
end;
$$;

drop trigger if exists tr_profiles_protect_sensitive on public.profiles;
create trigger tr_profiles_protect_sensitive
  before update on public.profiles
  for each row execute function public.tr_protect_profile_sensitive_columns();

-- 2. Restrict regular users on support_tickets UPDATE to closing their own ticket only
create or replace function public.tr_protect_support_ticket_update()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if current_setting('role', true) = 'service_role'
     or session_user in ('postgres', 'supabase_admin')
     or public.is_superadmin() then
    return new;
  end if;

  -- Trigger tr_sync_ticket_on_message runs as security definer when inserting a message;
  -- for direct user updates, only allow closing their own ticket.
  if new.ticket_number is distinct from old.ticket_number
     or new.user_id is distinct from old.user_id
     or new.subject is distinct from old.subject
     or new.category is distinct from old.category
     or new.priority is distinct from old.priority
     or new.assigned_to is distinct from old.assigned_to
     or new.resolved_at is distinct from old.resolved_at
     or (new.status is distinct from old.status and new.status <> 'closed') then
    raise exception 'Unauthorized: solo puedes cerrar tu propio ticket.';
  end if;

  return new;
end;
$$;

drop trigger if exists tr_support_tickets_protect_update on public.support_tickets;
create trigger tr_support_tickets_protect_update
  before update on public.support_tickets
  for each row execute function public.tr_protect_support_ticket_update();

-- 3. Minimal public RPC for app_settings (hide gateway IDs from anonymous/regular table reads)
create or replace function public.get_public_app_settings()
returns table(
  google_auth_enabled boolean,
  registration_enabled boolean,
  maintenance_mode boolean,
  payment_provider text,
  payment_mode text,
  wacoin_cost_per_message integer
)
language sql
security definer
set search_path to 'public'
as $$
  select
    google_auth_enabled,
    registration_enabled,
    maintenance_mode,
    payment_provider,
    payment_mode,
    wacoin_cost_per_message
  from public.app_settings
  where id = 1;
$$;

revoke all on function public.get_public_app_settings() from public;
grant execute on function public.get_public_app_settings() to anon, authenticated;

drop policy if exists "Public read app settings" on public.app_settings;
create policy "Master read app settings"
  on public.app_settings for select
  using (is_superadmin());
