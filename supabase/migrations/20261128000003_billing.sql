-- 0003: billing bookkeeping. Plan and seat limit are written only by the Stripe webhook (service role).
alter table subscriptions
  add column stripe_price_id text,
  add column cancel_at_period_end boolean not null default false,
  add column last_event_at timestamptz;          -- ignore Stripe events older than the last one applied
alter table stripe_events add column processed_at timestamptz;
create index on subscriptions (stripe_customer_id);
