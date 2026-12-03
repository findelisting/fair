-- Pilot step 4 (ADR 0015): the admin form.
-- 1. Product photo and product page link on skus.
-- 2. The dashboard link token, encrypted with the app secret, so the admin page can show the link again.
--    The SHA-256 stays the only thing the dashboard checks.
-- 3. Public storage bucket for product photos and logos (JPEG, PNG, WebP; at most 2 MB each).
-- 4. upsert_company() writes the new fields.
-- 5. delete_company() removes a pilot company and everything it collected. Refuses fairafric.

alter table public.skus
  add column image_path text check (image_path is null or (image_path ~ '^https://[^[:space:]]+$' and length(image_path) <= 500)),
  add column link text check (link is null or (link ~ '^https://[^[:space:]]+$' and length(link) <= 500));

alter table public.companies
  add column dashboard_token_enc text check (dashboard_token_enc is null or length(dashboard_token_enc) <= 200);

alter table public.companies drop constraint if exists companies_logo_path_check;
alter table public.companies add constraint companies_logo_path_check
  check (logo_path is null or (logo_path ~ '^(https://|/)[^[:space:]]+$' and length(logo_path) <= 500));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pilot-images', 'pilot-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Same as 20261202130000_pilot_codes.sql, plus skus.image_path, skus.link and companies.dashboard_token_enc.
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

create or replace function public.delete_company(p_company text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.companies where id = p_company and kind = 'pilot') then
    raise exception 'not a pilot company: %', coalesce(p_company, 'null');
  end if;
  delete from public.clicks where company_id = p_company;
  delete from public.scan_events where company_id = p_company;
  delete from public.page_views where company_id = p_company;
  delete from public.feedback where company_id = p_company;
  delete from public.web_aggregates where company_id = p_company;
  delete from public.codes where company_id = p_company;
  delete from public.collection_skus
    where collection_id in (select id from public.collections where company_id = p_company);
  delete from public.collections where company_id = p_company;
  delete from public.skus where company_id = p_company;
  delete from public.campaigns where company_id = p_company;
  delete from public.companies where id = p_company;
end;
$$;

revoke all on function public.delete_company(text) from public, anon, authenticated;
grant execute on function public.delete_company(text) to service_role;
