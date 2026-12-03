-- Pilot step 2 (ADR 0015): codes that send a shopper straight to the brand's own product page,
-- and upsert_company(), which writes one pilot company from companies/<slug>/company.json.

-- ---------------------------------------------------------------------------
-- 1. codes: target_type 'brand' with a target_url
-- ---------------------------------------------------------------------------

alter table public.codes add column target_url text
  check (target_url is null or (target_url ~ '^https://[^[:space:]]+$' and length(target_url) <= 500));

-- Replace the two check constraints that list the target types (their names were generated).
do $$
declare con record;
begin
  for con in
    select conname from pg_constraint
    where conrelid = 'public.codes'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%target_type%'
  loop
    execute format('alter table public.codes drop constraint %I', con.conname);
  end loop;
end $$;

alter table public.codes add constraint codes_target_type_check
  check (target_type in ('product', 'feedback', 'shop', 'collection', 'brand'));

alter table public.codes add constraint codes_target_check check (
  (target_type in ('product', 'feedback', 'shop') and sku_id is not null and collection_id is null and target_url is null)
  or (target_type = 'collection' and collection_id is not null and sku_id is null and target_url is null)
  or (target_type = 'brand' and sku_id is not null and collection_id is null and target_url is not null)
);

-- ---------------------------------------------------------------------------
-- 2. upsert_company(payload): one pilot company in one transaction.
-- Payload shape: lib/companyConfig.ts CompanyPayload.
-- - Refuses fairafric and any non-pilot company.
-- - Refuses ids (SKU, collection, campaign, code) that already belong to another company.
-- - Products and codes no longer in the file are switched to inactive, never deleted
--   (their scans stay; a printed code then shows the "code inactive" page).
-- - The dashboard token hash is only written when the payload carries one.
-- ---------------------------------------------------------------------------

create or replace function public.upsert_company(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  co text := payload->'company'->>'id';
  clash text;
begin
  if co is null or co = 'fairafric' then
    raise exception 'not a pilot company id: %', coalesce(co, 'null');
  end if;
  if exists (select 1 from public.companies where id = co and kind <> 'pilot') then
    raise exception 'company % exists and is not a pilot company', co;
  end if;

  select string_agg(x, ', ') into clash from (
    select 'sku ' || s.id as x from public.skus s
      where s.company_id <> co and s.id in (select e->>'id' from jsonb_array_elements(payload->'skus') e)
    union all
    select 'collection ' || c.id from public.collections c
      where c.company_id <> co and c.id in (select e->>'id' from jsonb_array_elements(coalesce(payload->'collections', '[]')) e)
    union all
    select 'campaign ' || c.id from public.campaigns c
      where c.company_id <> co and c.id = payload->'campaign'->>'id'
    union all
    select 'code ' || c.id from public.codes c
      where c.company_id <> co and c.id in (select e->>'id' from jsonb_array_elements(payload->'codes') e)
  ) t;
  if clash is not null then
    raise exception 'already used by another company: %', clash;
  end if;

  insert into public.companies (id, name, kind, website, brand_color, logo_path, status)
  select co, x.name, 'pilot', x.website, x.brand_color, x.logo_path, x.status
  from jsonb_to_record(payload->'company') as x(name text, website text, brand_color text, logo_path text, status text)
  on conflict (id) do update set
    name = excluded.name, website = excluded.website, brand_color = excluded.brand_color,
    logo_path = excluded.logo_path, status = excluded.status;

  if payload->'company'->>'dashboard_token_hash' is not null then
    update public.companies set dashboard_token_hash = payload->'company'->>'dashboard_token_hash' where id = co;
  end if;

  insert into public.markets (code, name)
  values (payload->'market'->>'code', payload->'market'->>'name')
  on conflict (code) do nothing;

  insert into public.campaigns (id, name, channel, starts_on, ends_on, company_id)
  select x.id, x.name, x.channel, x.starts_on, x.ends_on, co
  from jsonb_to_record(payload->'campaign') as x(id text, name text, channel text, starts_on date, ends_on date)
  on conflict (id) do update set
    name = excluded.name,
    ends_on = greatest(public.campaigns.ends_on, excluded.ends_on);

  insert into public.skus (id, name, variety, format, description, status, company_id)
  select x.id, x.name, x.variety, x.format, x.description, 'active', co
  from jsonb_to_recordset(payload->'skus') as x(id text, name text, variety text, format text, description text)
  on conflict (id) do update set
    name = excluded.name, variety = excluded.variety, format = excluded.format,
    description = excluded.description, status = 'active';

  update public.skus set status = 'inactive'
  where company_id = co and id not in (select e->>'id' from jsonb_array_elements(payload->'skus') e);

  insert into public.collections (id, name, description, company_id)
  select x.id, x.name, x.description, co
  from jsonb_to_recordset(coalesce(payload->'collections', '[]')) as x(id text, name text, description text)
  on conflict (id) do update set name = excluded.name, description = excluded.description;

  delete from public.collection_skus
  where collection_id in (select id from public.collections where company_id = co);

  insert into public.collection_skus (collection_id, sku_id, position)
  select x.collection_id, x.sku_id, x.position
  from jsonb_to_recordset(coalesce(payload->'collection_skus', '[]')) as x(collection_id text, sku_id text, position int);

  insert into public.codes (id, label, target_type, sku_id, collection_id, target_url, campaign_id, market, status, company_id)
  select x.id, x.label, x.target_type, x.sku_id, x.collection_id, x.target_url, x.campaign_id, x.market, x.status, co
  from jsonb_to_recordset(payload->'codes') as x(
    id text, label text, target_type text, sku_id text, collection_id text, target_url text, campaign_id text, market text, status text)
  on conflict (id) do update set
    label = excluded.label, target_type = excluded.target_type, sku_id = excluded.sku_id,
    collection_id = excluded.collection_id, target_url = excluded.target_url,
    campaign_id = excluded.campaign_id, market = excluded.market, status = excluded.status;

  update public.codes set status = 'inactive'
  where company_id = co and id not in (select e->>'id' from jsonb_array_elements(payload->'codes') e);
end;
$$;

revoke all on function public.upsert_company(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_company(jsonb) to service_role;
