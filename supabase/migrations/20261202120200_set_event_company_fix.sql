-- Pilot step 1 fix (ADR 0015): set_event_company() read new.collection_id directly, which fails on
-- tables without that column (feedback, web_aggregates): 'record "new" has no field "collection_id"'.
-- It now reads the row through to_jsonb(new), where a missing column is simply null.

create or replace function public.set_event_company()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r jsonb := to_jsonb(new);
  derived text;
  given text := r ->> 'company_id';
begin
  if r ->> 'sku_id' is not null then
    select s.company_id into derived from public.skus s where s.id = r ->> 'sku_id';
  end if;
  if derived is null and r ->> 'collection_id' is not null then
    select c.company_id into derived from public.collections c where c.id = r ->> 'collection_id';
  end if;
  if derived is null and r ->> 'campaign_id' is not null then
    select c.company_id into derived from public.campaigns c where c.id = r ->> 'campaign_id';
  end if;

  if derived is null then
    derived := given;
  elsif given is not null and given <> derived then
    raise exception 'company_id % does not match the company % of the SKU, collection or campaign', given, derived;
  end if;

  if derived is null then
    raise exception 'cannot tell which company this row belongs to';
  end if;
  new.company_id := derived;
  return new;
end;
$$;

revoke all on function public.set_event_company() from public, anon, authenticated;
