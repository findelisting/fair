-- Pilot step 1 (ADR 0015): several companies in one database.
--
-- fairafric stays the demo company (kind = 'demo', synthetic data allowed).
-- Pilot companies (kind = 'pilot') hold real data only.
--
-- 1. companies table.
-- 2. company_id on catalogue and event tables. Existing rows become 'fairafric'.
--    Catalogue tables default to 'fairafric', so seed_demo keeps working unchanged.
--    Event tables take company_id from their SKU, collection or code (trigger), so a scan
--    of a pilot code can never be filed under fairafric, whatever the app code sends.
-- 3. country and city on scan_events (from the host's geo headers; never an IP).
-- 4. clicks table (outbound clicks from Finde product pages; filled from pilot step 4).
-- 5. reset_demo and replace_synthetic touch fairafric rows only. Pilot data survives a demo reset.
-- 6. record_scan files the scan under the code's company.
--
-- Markets stay shared: they are country codes, used by every company.

-- ---------------------------------------------------------------------------
-- 1. Companies
-- ---------------------------------------------------------------------------

create table public.companies (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  kind text not null default 'pilot' check (kind in ('demo', 'pilot')),
  website text check (website is null or website ~ '^https://'),
  brand_color text check (brand_color is null or brand_color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path text,
  -- SHA-256 (hex) of the dashboard link token. The token itself is never stored.
  dashboard_token_hash text unique check (dashboard_token_hash is null or dashboard_token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);

insert into public.companies (id, name, kind, website)
values ('fairafric', 'fairafric', 'demo', 'https://www.fairafric.com');

-- ---------------------------------------------------------------------------
-- 2. company_id everywhere
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['collections', 'skus', 'campaigns', 'codes'] loop
    execute format(
      'alter table public.%I add column company_id text not null default %L references public.companies (id)',
      t, 'fairafric');
    execute format('create index %I on public.%I (company_id)', t || '_company_idx', t);
  end loop;

  -- Event tables: existing rows are fairafric; new rows get company_id from the trigger below.
  foreach t in array array['scan_events', 'page_views', 'feedback', 'web_aggregates'] loop
    execute format('alter table public.%I add column company_id text references public.companies (id)', t);
    execute format('update public.%I set company_id = %L where company_id is null', t, 'fairafric');
    execute format('alter table public.%I alter column company_id set not null', t);
    execute format('create index %I on public.%I (company_id)', t || '_company_idx', t);
  end loop;
end $$;

-- Fills company_id on an event row from what the row points at. A company_id sent by the app
-- must match; a mismatch is refused, so one company's events can never land in another's data.
create or replace function public.set_event_company()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  derived text;
begin
  if new.sku_id is not null then
    select s.company_id into derived from public.skus s where s.id = new.sku_id;
  end if;
  if derived is null and new.collection_id is not null then
    select c.company_id into derived from public.collections c where c.id = new.collection_id;
  end if;
  if derived is null and new.campaign_id is not null then
    select c.company_id into derived from public.campaigns c where c.id = new.campaign_id;
  end if;

  if derived is null then
    derived := new.company_id;
  elsif new.company_id is not null and new.company_id <> derived then
    raise exception 'company_id % does not match the company % of the SKU, collection or campaign', new.company_id, derived;
  end if;

  if derived is null then
    raise exception 'cannot tell which company this row belongs to';
  end if;
  new.company_id := derived;
  return new;
end;
$$;

create trigger scan_events_set_company before insert on public.scan_events
  for each row execute function public.set_event_company();
create trigger page_views_set_company before insert on public.page_views
  for each row execute function public.set_event_company();
create trigger feedback_set_company before insert on public.feedback
  for each row execute function public.set_event_company();
create trigger web_aggregates_set_company before insert on public.web_aggregates
  for each row execute function public.set_event_company();

-- ---------------------------------------------------------------------------
-- 3. Coarse location on scans. Country is ISO 3166-1 alpha-2; city is a plain name.
-- ---------------------------------------------------------------------------

alter table public.scan_events
  add column country text check (country is null or country ~ '^[A-Z]{2}$'),
  add column city text check (city is null or length(city) <= 80);

-- ---------------------------------------------------------------------------
-- 4. Outbound clicks
-- ---------------------------------------------------------------------------

create table public.clicks (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  company_id text not null references public.companies (id),
  sku_id text references public.skus (id),
  collection_id text references public.collections (id),
  campaign_id text references public.campaigns (id),
  market text references public.markets (code),
  target text not null check (target in ('shop', 'website')),
  source text not null default 'live' check (source in ('live', 'synthetic'))
);

create index clicks_company_ts_idx on public.clicks (company_id, ts);

create trigger clicks_set_company before insert on public.clicks
  for each row execute function public.set_event_company();

-- Same lockdown as every other table: RLS on, no policies, public roles get nothing.
do $$
declare t text;
begin
  foreach t in array array['companies', 'clicks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated, public', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

revoke all on all sequences in schema public from anon, authenticated, public;
grant usage, select on all sequences in schema public to service_role;

revoke all on function public.set_event_company() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Demo reset and synthetic data: fairafric only
-- ---------------------------------------------------------------------------

-- Deletes all fairafric data (live scans and feedback included) and seeds again.
-- Pilot companies' rows are never touched. Markets are shared, so they are upserted, not deleted.
-- One function call is one transaction: if anything fails, the old data stays.
create or replace function public.reset_demo(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.clicks where company_id = 'fairafric';
  delete from public.scan_events where company_id = 'fairafric';
  delete from public.page_views where company_id = 'fairafric';
  delete from public.feedback where company_id = 'fairafric';
  delete from public.web_aggregates where company_id = 'fairafric';
  delete from public.codes where company_id = 'fairafric';
  delete from public.collection_skus
    where collection_id in (select id from public.collections where company_id = 'fairafric');
  delete from public.campaigns where company_id = 'fairafric';
  delete from public.skus where company_id = 'fairafric';
  delete from public.collections where company_id = 'fairafric';
  perform public.seed_demo(payload);
end;
$$;

revoke all on function public.reset_demo(jsonb) from public, anon, authenticated;
grant execute on function public.reset_demo(jsonb) to service_role;

-- Replaces fairafric's synthetic history in one transaction. Pilot companies never hold
-- synthetic rows; the company filter makes sure this function cannot touch them anyway.
create or replace function public.replace_synthetic(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.scan_events where source = 'synthetic' and company_id = 'fairafric';
  delete from public.page_views where source = 'synthetic' and company_id = 'fairafric';
  delete from public.feedback where source = 'synthetic' and company_id = 'fairafric';
  delete from public.web_aggregates where company_id = 'fairafric';

  insert into public.scan_events (ts, code_id, sku_id, collection_id, campaign_id, market, device_type, language, is_bot, source, company_id)
  select x.ts, x.code_id, x.sku_id, x.collection_id, x.campaign_id, x.market, x.device_type, x.language, false, 'synthetic', 'fairafric'
  from jsonb_to_recordset(coalesce(payload->'scan_events', '[]')) as x(
    ts timestamptz, code_id text, sku_id text, collection_id text, campaign_id text, market text, device_type text, language text);

  insert into public.page_views (ts, page, sku_id, collection_id, campaign_id, market, source, company_id)
  select x.ts, x.page, x.sku_id, x.collection_id, x.campaign_id, x.market, 'synthetic', 'fairafric'
  from jsonb_to_recordset(coalesce(payload->'page_views', '[]')) as x(
    ts timestamptz, page text, sku_id text, collection_id text, campaign_id text, market text);

  insert into public.feedback (ts, sku_id, campaign_id, market, rating, taste_note, free_text, themes, source, company_id)
  select x.ts, x.sku_id, x.campaign_id, x.market, x.rating, x.taste_note, x.free_text, x.themes, 'synthetic', 'fairafric'
  from jsonb_to_recordset(coalesce(payload->'feedback', '[]')) as x(
    ts timestamptz, sku_id text, campaign_id text, market text, rating int, taste_note text, free_text text, themes text[]);

  insert into public.web_aggregates (day, sku_id, campaign_id, market, sessions, page_views, video_plays, shop_clicks, company_id)
  select x.day, x.sku_id, x.campaign_id, x.market, x.sessions, x.page_views, x.video_plays, x.shop_clicks, 'fairafric'
  from jsonb_to_recordset(coalesce(payload->'web_aggregates', '[]')) as x(
    day date, sku_id text, campaign_id text, market text, sessions int, page_views int, video_plays int, shop_clicks int);
end;
$$;

revoke all on function public.replace_synthetic(jsonb) from public, anon, authenticated;
grant execute on function public.replace_synthetic(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 6. record_scan: same signature as before; the scan is filed under the code's company.
-- (The trigger would derive it anyway; setting it here keeps the intent visible.)
-- ---------------------------------------------------------------------------

create or replace function public.record_scan(
  p_code text,
  p_record boolean,
  p_device text,
  p_language text,
  p_is_bot boolean
)
returns table (
  status text,
  target_type text,
  sku_id text,
  collection_id text,
  campaign_id text,
  market text
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  c public.codes%rowtype;
begin
  select * into c from public.codes where public.codes.id = p_code;
  if not found then
    return;
  end if;

  if c.status = 'active' and p_record then
    insert into public.scan_events
      (code_id, sku_id, collection_id, campaign_id, market, device_type, language, is_bot, source, company_id)
    values
      (c.id, c.sku_id, c.collection_id, c.campaign_id, c.market, p_device, p_language, coalesce(p_is_bot, false), 'live', c.company_id);
  end if;

  return query select c.status, c.target_type, c.sku_id, c.collection_id, c.campaign_id, c.market;
end;
$$;

revoke all on function public.record_scan(text, boolean, text, text, boolean) from public, anon, authenticated;
grant execute on function public.record_scan(text, boolean, text, text, boolean) to service_role;
