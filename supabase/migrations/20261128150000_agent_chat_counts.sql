-- Guided chat (ADR 0014, decision 4): one read-only counting function for every chat question.
-- Returns one row per group (or one row 'all' without a group), ordered by amount descending, then key:
--   key, label, total (rows), live, synthetic, amount (sum of the measured value), first_ts, last_ts
-- amount equals total for counts; it is the sum of ratings for 'rating' and of the daily figures for website metrics.

create or replace function public.agent_chat_counts(
  p_metric text,
  p_group text,
  p_sku text,
  p_market text,
  p_campaign text,
  p_page text,
  p_days int
)
returns table (key text, label text, total bigint, live bigint, synthetic bigint, amount bigint, first_ts timestamptz, last_ts timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with since as (
    select case when p_days is null then null else now() - make_interval(days => p_days) end as ts
  ),
  base as (
    select case p_group
             when 'sku' then coalesce(e.sku_id, e.collection_id)
             when 'market' then e.market
             when 'campaign' then e.campaign_id
             when 'device' then e.device_type
             when 'code' then e.code_id
             else 'all'
           end as k,
           e.source, e.ts, 1::bigint as v
    from public.scan_events e, since
    where p_metric = 'scans' and e.is_bot = false
      and (p_sku is null or e.sku_id = p_sku)
      and (p_market is null or e.market = p_market)
      and (p_campaign is null or e.campaign_id = p_campaign)
      and (since.ts is null or e.ts >= since.ts)
    union all
    select case p_group
             when 'sku' then f.sku_id
             when 'market' then f.market
             when 'campaign' then f.campaign_id
             else 'all'
           end,
           f.source, f.ts, case when p_metric = 'rating' then f.rating::bigint else 1::bigint end
    from public.feedback f, since
    where p_metric in ('feedback', 'rating')
      and (p_sku is null or f.sku_id = p_sku)
      and (p_market is null or f.market = p_market)
      and (p_campaign is null or f.campaign_id = p_campaign)
      and (since.ts is null or f.ts >= since.ts)
    union all
    select t.theme, t.source, t.ts, 1::bigint
    from (
      select unnest(f.themes) as theme, f.source, f.ts
      from public.feedback f, since
      where p_metric = 'themes'
        and (p_sku is null or f.sku_id = p_sku)
        and (p_market is null or f.market = p_market)
        and (p_campaign is null or f.campaign_id = p_campaign)
        and (since.ts is null or f.ts >= since.ts)
    ) t
    union all
    select case p_group
             when 'sku' then coalesce(p.sku_id, p.collection_id)
             when 'market' then p.market
             when 'campaign' then p.campaign_id
             when 'page' then p.page
             else 'all'
           end,
           p.source, p.ts, 1::bigint
    from public.page_views p, since
    where p_metric = 'pageViews'
      and (p_sku is null or p.sku_id = p_sku)
      and (p_market is null or p.market = p_market)
      and (p_campaign is null or p.campaign_id = p_campaign)
      and (p_page is null or p.page = p_page)
      and (since.ts is null or p.ts >= since.ts)
    union all
    select case p_group
             when 'sku' then w.sku_id
             when 'market' then w.market
             when 'campaign' then w.campaign_id
             else 'all'
           end,
           'synthetic', w.day::timestamptz,
           case p_metric when 'sessions' then w.sessions when 'videoPlays' then w.video_plays else w.shop_clicks end::bigint
    from public.web_aggregates w, since
    where p_metric in ('sessions', 'videoPlays', 'shopClicks')
      and (p_sku is null or w.sku_id = p_sku)
      and (p_market is null or w.market = p_market)
      and (p_campaign is null or w.campaign_id = p_campaign)
      and (since.ts is null or w.day >= (since.ts at time zone 'Europe/Berlin')::date)
  ),
  g as (
    select coalesce(b.k, 'none') as k,
           count(*) as total,
           count(*) filter (where b.source = 'live') as live,
           count(*) filter (where b.source = 'synthetic') as synthetic,
           sum(b.v)::bigint as amount,
           min(b.ts) as first_ts,
           max(b.ts) as last_ts
    from base b
    group by coalesce(b.k, 'none')
  )
  select g.k,
         case
           when p_group = 'sku' then coalesce(sk.name, col.name || ' (collection code)', g.k)
           when p_group = 'market' then coalesce(mk.name, 'No market')
           when p_group = 'campaign' then coalesce(cp.name, 'No campaign')
           when p_group = 'code' then coalesce(cd.label, g.k)
           when p_group = 'device' then upper(left(g.k, 1)) || substr(g.k, 2)
           when p_group = 'page' then upper(left(g.k, 1)) || substr(g.k, 2) || ' page'
           when p_metric = 'themes' then upper(left(g.k, 1)) || substr(g.k, 2)
           else 'All'
         end,
         g.total, g.live, g.synthetic, g.amount, g.first_ts, g.last_ts
  from g
  left join public.skus sk on sk.id = g.k
  left join public.collections col on col.id = g.k
  left join public.markets mk on mk.code = g.k
  left join public.campaigns cp on cp.id = g.k
  left join public.codes cd on cd.id = g.k
  order by g.amount desc, g.k asc;
$$;

revoke all on function public.agent_chat_counts(text, text, text, text, text, text, int) from public, anon, authenticated;
grant execute on function public.agent_chat_counts(text, text, text, text, text, text, int) to service_role;
