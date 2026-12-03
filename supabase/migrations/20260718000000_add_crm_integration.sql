-- Migration: Add CRM Integration Tables (API Keys & Webhooks)
-- Created At: 2026-07-18T00:17:40-05:00

-- 1. Create crm_api_keys table
create table if not exists public.crm_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade not null,
  nickname text not null,
  api_key_hash text not null unique,
  key_prefix text not null,
  created_at timestamptz default now() not null,
  last_used_at timestamptz
);

-- Enable RLS for crm_api_keys
alter table public.crm_api_keys enable row level security;

-- Policies for crm_api_keys
drop policy if exists "Users can view their own crm api keys" on public.crm_api_keys;
create policy "Users can view their own crm api keys"
  on public.crm_api_keys for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own crm api keys" on public.crm_api_keys;
create policy "Users can insert their own crm api keys"
  on public.crm_api_keys for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own crm api keys" on public.crm_api_keys;
create policy "Users can delete their own crm api keys"
  on public.crm_api_keys for delete
  using (auth.uid() = user_id);


-- 2. Create crm_webhooks table
create table if not exists public.crm_webhooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade not null,
  url text not null,
  secret text not null,
  events text[] not null,
  is_active boolean default true not null,
  created_at timestamptz default now() not null
);

-- Enable RLS for crm_webhooks
alter table public.crm_webhooks enable row level security;

-- Policies for crm_webhooks
drop policy if exists "Users can view their own crm webhooks" on public.crm_webhooks;
create policy "Users can view their own crm webhooks"
  on public.crm_webhooks for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own crm webhooks" on public.crm_webhooks;
create policy "Users can insert their own crm webhooks"
  on public.crm_webhooks for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own crm webhooks" on public.crm_webhooks;
create policy "Users can update their own crm webhooks"
  on public.crm_webhooks for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own crm webhooks" on public.crm_webhooks;
create policy "Users can delete their own crm webhooks"
  on public.crm_webhooks for delete
  using (auth.uid() = user_id);

-- Create index for quick lookups on API Key hashes
create index if not exists crm_api_keys_hash_idx on public.crm_api_keys (api_key_hash);
create index if not exists crm_webhooks_user_idx on public.crm_webhooks (user_id);
