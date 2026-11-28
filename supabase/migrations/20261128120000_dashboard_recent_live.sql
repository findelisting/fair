-- Slice 13 (ADR 0013, decision 6): dashboard_summary also returns scans.recentLive,
-- the last 5 live, non-bot scans in the selection, for the "What a scan records" panel.
-- Fields: time, code label, SKU, campaign, market, device type and language. Nothing else is stored per scan.
-- Everything else is unchanged from 20261126190000_dashboard.sql.

create or replace function public.dashboard_summary(p_view text, p_id text, p_market text default null, p_campaign text default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  since timestamptz := now() - interval '60 days';
  members text[];
  result jsonb;
begin
  if p_view not in ('product', 'collection') then
    raise exception 'unknown view %', p_view;
  end if;
  if p_view = 'collection' then
    select coalesce(array_agg(cs.sku_id), '{}') into members from public.collection_skus cs where cs.collection_id = p_id;
  else
    members := array[p_id];
  end if;

  with
  s as (
    select e.ts, e.source, e.campaign_id, e.market, coalesce(e.sku_id, '') as sku_key, e.code_id, e.device_type, e.language
    from public.scan_events e
    where not e.is_bot and e.ts >= since
      and (e.sku_id = any (members) or (p_view = 'collection' and e.collection_id = p_id))
      and (p_market is null or e.market = p_market)
      and (p_campaign is null or e.campaign_id = p_campaign)
  ),
  pv as (
    select v.page, v.source
    from public.page_views v
    where v.ts >= since
      and (v.sku_id = any (members) or (p_view = 'collection' and v.collection_id = p_id))
      and (p_market is null or v.market = p_market)
      and (p_campaign is null or v.campaign_id = p_campaign)
  ),
  f as (
    select fb.*
    from public.feedback fb
    where fb.ts >= since
      and fb.sku_id = any (members)
      and (p_market is null or fb.market = p_market)
      and (p_campaign is null or fb.campaign_id = p_campaign)
  ),
  w as (
    select wa.*
    from public.web_aggregates wa
    where wa.day >= (since at time zone 'Europe/Berlin')::date
      and wa.sku_id = any (members)
      and (p_market is null or wa.market = p_market)
      and (p_campaign is null or wa.campaign_id = p_campaign)
  )
  select jsonb_build_object(
    'asOf', now(),
    'scans', jsonb_build_object(
      'total', (select jsonb_build_object('live', count(*) filter (where source = 'live'), 'synthetic', count(*) filter (where source = 'synthetic')) from s),
      'lastLive', (select max(ts) from s where source = 'live'),
      'byDay', coalesce((select jsonb_agg(x order by x.key) from (
        select (ts at time zone 'Europe/Berlin')::date::text as key,
               count(*) filter (where source = 'live') as live, count(*) filter (where source = 'synthetic') as synthetic
        from s group by 1) x), '[]'),
      'byCampaign', coalesce((select jsonb_agg(x order by x.live + x.synthetic desc, x.key) from (
        select campaign_id as key, count(*) filter (where source = 'live') as live, count(*) filter (where source = 'synthetic') as synthetic
        from s group by 1) x), '[]'),
      'byMarket', coalesce((select jsonb_agg(x order by x.live + x.synthetic desc, x.key) from (
        select market as key, count(*) filter (where source = 'live') as live, count(*) filter (where source = 'synthetic') as synthetic
        from s group by 1) x), '[]'),
      'bySku', coalesce((select jsonb_agg(x order by x.live + x.synthetic desc, x.key) from (
        select sku_key as key, count(*) filter (where source = 'live') as live, count(*) filter (where source = 'synthetic') as synthetic
        from s where sku_key <> '' group by 1) x), '[]'),
      'collectionCode', (select jsonb_build_object('live', count(*) filter (where source = 'live'), 'synthetic', count(*) filter (where source = 'synthetic')) from s where sku_key = ''),
      'recentLive', coalesce((select jsonb_agg(x order by x.ts desc) from (
        select s.ts, c.label as "codeLabel", nullif(s.sku_key, '') as sku, s.campaign_id as campaign, s.market,
               s.device_type as device, s.language
        from s join public.codes c on c.id = s.code_id
        where s.source = 'live' order by s.ts desc limit 5) x), '[]')
    ),
    'pageViews', jsonb_build_object(
      'byPage', coalesce((select jsonb_agg(x order by x.key) from (
        select page as key, count(*) filter (where source = 'live') as live, count(*) filter (where source = 'synthetic') as synthetic
        from pv group by 1) x), '[]')
    ),
    'feedback', jsonb_build_object(
      'total', (select jsonb_build_object('live', count(*) filter (where source = 'live'), 'synthetic', count(*) filter (where source = 'synthetic')) from f),
      'avgRating', (select round(avg(rating)::numeric, 1) from f),
      'themes', coalesce((select jsonb_agg(x order by x.live + x.synthetic desc, x.key) from (
        select t as key, count(*) filter (where source = 'live') as live, count(*) filter (where source = 'synthetic') as synthetic
        from f, unnest(f.themes) as t group by 1) x), '[]'),
      'recent', coalesce((select jsonb_agg(x order by x.ts desc) from (
        select ts, sku_id as sku, rating, taste_note as "tasteNote", free_text as "freeText", campaign_id as campaign, market
        from f where source = 'live' order by ts desc limit 5) x), '[]')
    ),
    'web', jsonb_build_object(
      'total', (select jsonb_build_object(
        'sessions', coalesce(sum(sessions), 0), 'pageViews', coalesce(sum(page_views), 0),
        'videoPlays', coalesce(sum(video_plays), 0), 'shopClicks', coalesce(sum(shop_clicks), 0)) from w),
      'byDay', coalesce((select jsonb_agg(x order by x.key) from (
        select day::text as key, sum(sessions) as sessions from w group by 1) x), '[]')
    )
  ) into result;
  return result;
end;
$$;

revoke all on function public.dashboard_summary(text, text, text, text) from public, anon, authenticated;
grant execute on function public.dashboard_summary(text, text, text, text) to service_role;
