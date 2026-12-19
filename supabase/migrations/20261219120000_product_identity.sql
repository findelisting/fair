-- Platform slice 2b (ADR 0016): product identity fields, draft or published, extra photos and links.
-- 1. skus: brand, gtin, category, variant, publish_status, created_at, updated_at. Existing rows stay published.
-- 2. product_media: extra photos and links per product (company_id from the set_event_company trigger).
-- 3. clicks.target may be 'link' (an extra link on the product page).
-- 4. upsert_company() writes the new fields and replaces each product's media.

alter table public.skus
  add column brand text check (brand is null or length(brand) <= 80),
  add column gtin text check (gtin is null or gtin ~ '^([0-9]{8}|[0-9]{12,14})$'),
  add column category text check (category is null or length(category) <= 40),
  add column variant text check (variant is null or length(variant) <= 40),
  add column publish_status text not null default 'published' check (publish_status in ('draft', 'published')),
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();

create unique index skus_company_gtin_key on public.skus (company_id, gtin) where gtin is not null;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_updated_at() from public, anon, authenticated;

create trigger skus_touch_updated_at before update on public.skus
  for each row execute function public.touch_updated_at();

create table public.product_media (
  id bigint generated always as identity primary key,
  company_id text not null references public.companies (id),
  sku_id text not null references public.skus (id) on delete cascade,
  kind text not null check (kind in ('image', 'link')),
  url text not null check (url ~ '^https://[^[:space:]]+$' and length(url) <= 500),
  label text check (label is null or length(label) between 1 and 40),
  position int not null check (position between 0 and 3),
  created_at timestamptz not null default now(),
  check (kind = 'image' or label is not null),
  unique (sku_id, kind, position)
);

create index product_media_company_idx on public.product_media (company_id);

create trigger product_media_set_company before insert on public.product_media
  for each row execute function public.set_event_company();

alter table public.product_media enable row level security;
alter table public.product_media force row level security;
revoke all on table public.product_media from anon, authenticated, public;
grant all on table public.product_media to service_role;
revoke all on all sequences in schema public from anon, authenticated, public;
grant usage, select on all sequences in schema public to service_role;

alter table public.clicks drop constraint if exists clicks_target_check;
alter table public.clicks add constraint clicks_target_check check (target in ('shop', 'website', 'video', 'link'));

-- Same as 20261209120000_pilot_flow.sql, plus the new skus columns and product_media.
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

  insert into public.companies (id, name, kind, website, brand_color, logo_path, status, flow_steps, video_url)
  select co, x.name, 'pilot', x.website, x.brand_color, x.logo_path, x.status,
    case when payload->'company' ? 'flow_steps'
      then array(select jsonb_array_elements_text(payload->'company'->'flow_steps'))
      else '{story,rate,video,shop}'::text[] end,
    x.video_url
  from jsonb_to_record(payload->'company') as x(name text, website text, brand_color text, logo_path text, status text, video_url text)
  on conflict (id) do update set
    name = excluded.name, website = excluded.website, brand_color = excluded.brand_color,
    logo_path = excluded.logo_path, status = excluded.status,
    flow_steps = excluded.flow_steps, video_url = excluded.video_url;

  if payload->'company'->>'dashboard_token_hash' is not null then
    update public.companies set
      dashboard_token_hash = payload->'company'->>'dashboard_token_hash',
      dashboard_token_enc = payload->'company'->>'dashboard_token_enc'
    where id = co;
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

  insert into public.skus (id, name, variety, format, description, status, image_path, link, company_id,
    brand, gtin, category, variant, publish_status)
  select x.id, x.name, coalesce(x.variety, ''), coalesce(x.format, ''), coalesce(x.description, ''), 'active', x.image_path, x.link, co,
    nullif(x.brand, ''), nullif(x.gtin, ''), nullif(x.category, ''), nullif(x.variant, ''), coalesce(x.publish_status, 'published')
  from jsonb_to_recordset(payload->'skus') as x(id text, name text, variety text, format text, description text, image_path text, link text,
    brand text, gtin text, category text, variant text, publish_status text)
  on conflict (id) do update set
    name = excluded.name, variety = excluded.variety, format = excluded.format,
    description = excluded.description, image_path = excluded.image_path, link = excluded.link, status = 'active',
    brand = excluded.brand, gtin = excluded.gtin, category = excluded.category, variant = excluded.variant,
    publish_status = excluded.publish_status;

  update public.skus set status = 'inactive'
  where company_id = co and id not in (select e->>'id' from jsonb_array_elements(payload->'skus') e);

  -- Media: only when the payload carries the key, so an older caller never wipes photos and links.
  -- Each listed product's media is replaced; rows for products outside this payload are refused.
  if payload ? 'media' then
    if exists (
      select 1 from jsonb_array_elements(payload->'media') e
      where e->>'sku_id' not in (select s->>'id' from jsonb_array_elements(payload->'skus') s)
    ) then
      raise exception 'media for a product that is not in this company';
    end if;
    delete from public.product_media
    where sku_id in (select e->>'id' from jsonb_array_elements(payload->'skus') e);
    insert into public.product_media (company_id, sku_id, kind, url, label, position)
    select co, x.sku_id, x.kind, x.url, nullif(x.label, ''), x.position
    from jsonb_to_recordset(payload->'media') as x(sku_id text, kind text, url text, label text, position int);
  end if;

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
