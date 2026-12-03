-- Migration: Square Webhook Idempotency, Event Audit, Out-of-Order Guard & Refund/Subscription Tracking

create table if not exists public.square_webhook_events (
  event_id text primary key,
  event_type text not null,
  merchant_id text,
  location_id text,
  environment text not null default 'sandbox' check (environment in ('sandbox', 'production')),
  entity_id text,
  event_created_at timestamptz,
  status text not null default 'processing' check (status in ('processing', 'processed', 'ignored', 'failed')),
  error_summary text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists square_webhook_events_entity_idx
  on public.square_webhook_events (entity_id, event_created_at desc);

alter table public.square_webhook_events enable row level security;

drop policy if exists "Superadmin read square webhook events" on public.square_webhook_events;
create policy "Superadmin read square webhook events"
  on public.square_webhook_events for select
  using (is_superadmin());

-- Extend public.subscriptions for idempotent payment/subscription tracking
alter table public.subscriptions
  add column if not exists external_payment_id text,
  add column if not exists merchant_id text,
  add column if not exists environment text not null default 'sandbox';

create unique index if not exists subscriptions_external_payment_id_uidx
  on public.subscriptions (external_payment_id)
  where external_payment_id is not null;

create unique index if not exists subscriptions_external_sub_id_uidx
  on public.subscriptions (external_subscription_id)
  where external_subscription_id is not null;
