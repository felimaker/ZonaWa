-- Migration: Master Superadmin Module, Strict ID+Email Lock, Operational RLS & Support Tickets

-- 1. Ensure exclusive Master account (86d4e6b9-6851-4f5d-b26e-3212af439531 / zonadinero@gmail.com)
update public.profiles
set role = 'superadmin',
    email = 'zonadinero@gmail.com',
    plan = 'scale',
    plan_expires_at = greatest(coalesce(plan_expires_at, now()), now() + interval '10 years'),
    updated_at = now()
where id = '86d4e6b9-6851-4f5d-b26e-3212af439531'::uuid;

-- Demote any other accidental superadmin rows so only the Master UUID+email has access
update public.profiles
set role = 'user',
    updated_at = now()
where role = 'superadmin'
  and id <> '86d4e6b9-6851-4f5d-b26e-3212af439531'::uuid;

-- 2. Strict is_superadmin() locked to BOTH UUID and email
create or replace function public.is_superadmin()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  jwt_email text;
begin
  if auth.uid() is null or auth.uid() <> '86d4e6b9-6851-4f5d-b26e-3212af439531'::uuid then
    return false;
  end if;

  jwt_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  if jwt_email <> 'zonadinero@gmail.com' then
    return false;
  end if;

  return exists (
    select 1 from public.profiles
    where id = '86d4e6b9-6851-4f5d-b26e-3212af439531'::uuid
      and role = 'superadmin'
      and lower(coalesce(email, '')) = 'zonadinero@gmail.com'
  );
end;
$$;

-- 3. Operational Read/Manage RLS Policies for Master data flow visibility
drop policy if exists "Superadmin read all whatsapp numbers" on public.whatsapp_numbers;
create policy "Superadmin read all whatsapp numbers"
  on public.whatsapp_numbers for select
  using (is_superadmin());

drop policy if exists "Superadmin read all wacoin transactions" on public.wacoin_transactions;
create policy "Superadmin read all wacoin transactions"
  on public.wacoin_transactions for select
  using (is_superadmin());

drop policy if exists "Superadmin read all usage logs" on public.usage_logs;
create policy "Superadmin read all usage logs"
  on public.usage_logs for select
  using (is_superadmin());

drop policy if exists "Superadmin read all audit logs" on public.audit_logs;
create policy "Superadmin read all audit logs"
  on public.audit_logs for select
  using (is_superadmin());

drop policy if exists "Superadmin read all conversations" on public.conversations;
create policy "Superadmin read all conversations"
  on public.conversations for select
  using (is_superadmin());

-- 4. Support Tickets System
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number serial,
  user_id uuid references public.profiles(id) on delete cascade not null,
  subject text not null,
  category text not null default 'general'
    check (category in ('general', 'billing', 'technical', 'whatsapp', 'ai_agents', 'wacoins')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'waiting_user', 'resolved', 'closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_user_idx
  on public.support_tickets (user_id, created_at desc);

create index if not exists support_tickets_status_idx
  on public.support_tickets (status, last_message_at desc);

alter table public.support_tickets enable row level security;

drop policy if exists "Users view own support tickets" on public.support_tickets;
create policy "Users view own support tickets"
  on public.support_tickets for select
  using (auth.uid() = user_id or is_superadmin());

drop policy if exists "Users create own support tickets" on public.support_tickets;
create policy "Users create own support tickets"
  on public.support_tickets for insert
  with check (auth.uid() = user_id);

drop policy if exists "Superadmin manage all support tickets" on public.support_tickets;
create policy "Superadmin manage all support tickets"
  on public.support_tickets for all
  using (is_superadmin())
  with check (is_superadmin());

drop policy if exists "Users close own support tickets" on public.support_tickets;
create policy "Users close own support tickets"
  on public.support_tickets for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Support Ticket Messages
create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references public.support_tickets(id) on delete cascade not null,
  sender_id uuid references public.profiles(id) on delete cascade not null,
  sender_role text not null default 'user' check (sender_role in ('user', 'master')),
  message text not null,
  is_internal_note boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists support_ticket_messages_ticket_idx
  on public.support_ticket_messages (ticket_id, created_at asc);

alter table public.support_ticket_messages enable row level security;

drop policy if exists "View ticket messages" on public.support_ticket_messages;
create policy "View ticket messages"
  on public.support_ticket_messages for select
  using (
    is_superadmin()
    or (
      not is_internal_note
      and exists (
        select 1 from public.support_tickets t
        where t.id = support_ticket_messages.ticket_id
          and t.user_id = auth.uid()
      )
    )
  );

drop policy if exists "Users reply to own tickets" on public.support_ticket_messages;
create policy "Users reply to own tickets"
  on public.support_ticket_messages for insert
  with check (
    sender_id = auth.uid()
    and sender_role = 'user'
    and is_internal_note = false
    and exists (
      select 1 from public.support_tickets t
      where t.id = support_ticket_messages.ticket_id
        and t.user_id = auth.uid()
    )
  );

drop policy if exists "Superadmin manage all ticket messages" on public.support_ticket_messages;
create policy "Superadmin manage all ticket messages"
  on public.support_ticket_messages for all
  using (is_superadmin())
  with check (is_superadmin());

-- Trigger to keep ticket timestamps synced on new messages
create or replace function public.tr_sync_ticket_on_message()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.support_tickets
  set last_message_at = now(),
      updated_at = now(),
      status = case
        when new.sender_role = 'master' and not new.is_internal_note and status = 'open' then 'waiting_user'
        when new.sender_role = 'user' and status in ('waiting_user', 'resolved') then 'open'
        else status
      end
  where id = new.ticket_id;
  return new;
end;
$$;

drop trigger if exists tr_ticket_message_after_insert on public.support_ticket_messages;
create trigger tr_ticket_message_after_insert
  after insert on public.support_ticket_messages
  for each row execute function public.tr_sync_ticket_on_message();

-- 6. Master Operational RPCs (Manual Subscription & Exact Expiry Control)
create or replace function public.admin_grant_manual_subscription(
  target_user_id uuid,
  new_plan text,
  duration_days integer default 30,
  amount_cop integer default 0,
  grant_included_wacoins boolean default true,
  notes text default 'Activación manual Master'
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sub_id uuid;
  v_period_end timestamptz;
  v_included_wc integer := 0;
begin
  if not is_superadmin() then
    raise exception 'Unauthorized: Master only';
  end if;

  if new_plan not in ('free', 'starter', 'growth', 'scale') then
    raise exception 'Plan inválido: %', new_plan;
  end if;

  v_period_end := now() + make_interval(days => greatest(1, coalesce(duration_days, 30)));

  if grant_included_wacoins then
    select coalesce(included_wacoins, 0) into v_included_wc
    from public.subscription_plans
    where id = new_plan;
  end if;

  update public.profiles
  set plan = new_plan,
      plan_expires_at = case when new_plan = 'free' then null else v_period_end end,
      trial_ends_at = case when new_plan = 'free' then v_period_end else trial_ends_at end,
      wacoin_balance = wacoin_balance + coalesce(v_included_wc, 0),
      is_suspended = false,
      updated_at = now()
  where id = target_user_id;

  insert into public.subscriptions (
    user_id, provider, plan, amount_cop, status, current_period_end, environment
  ) values (
    target_user_id, 'manual', new_plan, greatest(0, coalesce(amount_cop, 0)), 'active', v_period_end, 'production'
  )
  returning id into v_sub_id;

  if coalesce(v_included_wc, 0) > 0 then
    insert into public.wacoin_transactions (user_id, amount, type, description)
    values (target_user_id, v_included_wc, 'subscription', notes || ' (' || new_plan || ')');
  end if;

  return v_sub_id;
end;
$$;

create or replace function public.admin_set_user_expiry(
  target_user_id uuid,
  new_expiry timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_plan text;
begin
  if not is_superadmin() then
    raise exception 'Unauthorized: Master only';
  end if;

  select plan into v_plan from public.profiles where id = target_user_id;

  if v_plan in ('free', 'basic') then
    update public.profiles
    set trial_ends_at = new_expiry,
        updated_at = now()
    where id = target_user_id;
  else
    update public.profiles
    set plan_expires_at = new_expiry,
        updated_at = now()
    where id = target_user_id;
  end if;

  return new_expiry;
end;
$$;
