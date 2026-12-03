-- Pilot step 5 (ADR 0015): record_scan() stores country and city, and tells the redirect
-- which company the code belongs to, so a pilot scan goes to that company's own subdomain.
-- New parameters default to null, so a caller that sends only the old five still works during a deploy.
-- The return type changes, so the old function is dropped first.

drop function public.record_scan(text, boolean, text, text, boolean);

create function public.record_scan(
  p_code text,
  p_record boolean,
  p_device text,
  p_language text,
  p_is_bot boolean,
  p_country text default null,
  p_city text default null
)
returns table (
  status text,
  target_type text,
  sku_id text,
  collection_id text,
  campaign_id text,
  market text,
  company_id text,
  company_kind text
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  c public.codes%rowtype;
  k text;
begin
  select * into c from public.codes where public.codes.id = p_code;
  if not found then
    return;
  end if;
  select co.kind into k from public.companies co where co.id = c.company_id;

  if c.status = 'active' and p_record then
    insert into public.scan_events
      (code_id, sku_id, collection_id, campaign_id, market, device_type, language, is_bot, source, company_id, country, city)
    values
      (c.id, c.sku_id, c.collection_id, c.campaign_id, c.market, p_device, p_language, coalesce(p_is_bot, false), 'live', c.company_id,
       case when p_country ~ '^[A-Z]{2}$' then p_country end,
       case when length(p_city) between 1 and 80 then p_city end);
  end if;

  return query select c.status, c.target_type, c.sku_id, c.collection_id, c.campaign_id, c.market, c.company_id, k;
end;
$$;

revoke all on function public.record_scan(text, boolean, text, text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.record_scan(text, boolean, text, text, boolean, text, text) to service_role;
