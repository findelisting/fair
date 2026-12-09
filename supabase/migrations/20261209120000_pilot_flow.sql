-- Guided scan flow (ADR 0015, addendum 2026-12-09).
-- 1. companies.flow_steps: the steps a shopper is guided through after a scan, in this order:
--    story (the product text), rate (stars, then an optional comment), video (a link to the company's
--    own video, never hosted or embedded here), shop (the product page on the company website).
--    The intro and the closing card are always shown, so they are not listed.
-- 2. companies.video_url: the company's own video page (https), or null.
-- 3. clicks.target may be 'video': a tap on "Watch our video" is counted like a website click.
-- 4. upsert_company() writes both new fields. A payload without flow_steps gets the default steps.

alter table public.companies
  add column flow_steps text[] not null default '{story,rate,video,shop}'
    check (flow_steps <@ array['story', 'rate', 'video', 'shop']::text[]),
  add column video_url text
    check (video_url is null or (video_url ~ '^https://[^[:space:]]+$' and length(video_url) <= 500));

alter table public.clicks drop constraint if exists clicks_target_check;
alter table public.clicks add constraint clicks_target_check check (target in ('shop', 'website', 'video'));

-- Same as 20261202140000_pilot_admin.sql, plus companies.flow_steps and companies.video_url.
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

  insert into public.skus (id, name, variety, format, description, status, image_path, link, company_id)
  select x.id, x.name, coalesce(x.variety, ''), coalesce(x.format, ''), coalesce(x.description, ''), 'active', x.image_path, x.link, co
  from jsonb_to_recordset(payload->'skus') as x(id text, name text, variety text, format text, description text, image_path text, link text)
  on conflict (id) do update set
    name = excluded.name, variety = excluded.variety, format = excluded.format,
    description = excluded.description, image_path = excluded.image_path, link = excluded.link, status = 'active';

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
